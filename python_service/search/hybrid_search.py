import os
import re
import logging
from typing import List, Dict, Any, Optional
from python_service.db.database import get_db_connection

logger = logging.getLogger("hybrid-search")

# Embedded ChromaDB initialization
CHROMA_AVAILABLE = False
collection = None

try:
    import chromadb
    CHROMA_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "data", "chroma_db")
    chroma_client = chromadb.PersistentClient(path=CHROMA_PATH)
    collection = chroma_client.get_or_create_collection(name="document_intelligence")
    CHROMA_AVAILABLE = True
    logger.info("ChromaDB vector database initialized successfully.")
except Exception as e:
    logger.warning(f"ChromaDB not available or failed to load: {e}. Falling back to keyword search.")

def index_document_vector(document_id: str, document_text: str, metadata: Dict[str, Any]):
    """Embeds and indexes document text into ChromaDB vector store."""
    if not CHROMA_AVAILABLE or collection is None:
        return

    try:
        # Construct rich context representation for semantic search
        doc_snippet = document_text[:4000]
        meta_clean = {
            "document_id": document_id,
            "filename": str(metadata.get("filename", "")),
            "file_type": str(metadata.get("file_type", "")),
            "supplier": str(metadata.get("supplier_name", "")),
            "invoice_number": str(metadata.get("invoice_number", "")),
            "total_amount": float(metadata.get("total_amount", 0.0) or 0.0)
        }

        collection.upsert(
            ids=[document_id],
            documents=[doc_snippet],
            metadatas=[meta_clean]
        )
        logger.info(f"Document {document_id} indexed in ChromaDB vector store.")
    except Exception as e:
        logger.error(f"Failed to index document {document_id} in vector store: {e}")

def keyword_search(
    query_term: Optional[str] = None,
    status: Optional[str] = None,
    supplier: Optional[str] = None,
    db_path: Optional[str] = None,
    limit: int = 20,
    ids: Optional[List[str]] = None
) -> List[Dict[str, Any]]:
    """Performs SQL-based keyword filtering and full-text search across documents and extractions."""
    conn = get_db_connection(db_path)
    cursor = conn.cursor()

    conditions = []
    params = []

    if status:
        conditions.append("d.status = ?")
        params.append(status)

    if supplier:
        conditions.append("e.supplier_name LIKE ?")
        params.append(f"%{supplier}%")

    if query_term:
        conditions.append("(d.filename LIKE ? OR d.raw_text LIKE ? OR e.invoice_number LIKE ? OR e.supplier_name LIKE ?)")
        term_param = f"%{query_term}%"
        params.extend([term_param, term_param, term_param, term_param])

    if ids is not None:
        conditions.append(f"d.id IN ({','.join('?' * len(ids))})")
        params.extend(ids)

    where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    sql = f"""
    SELECT 
        d.id, d.filename, d.file_type, d.file_size, d.status, d.total_pages, d.created_at,
        e.invoice_number, e.invoice_date, e.supplier_name, e.currency, e.total_amount,
        v.is_valid, v.requires_manual_review
    FROM documents d
    LEFT JOIN document_extractions e ON d.id = e.document_id
    LEFT JOIN document_validations v ON d.id = v.document_id
    {where_clause}
    ORDER BY d.created_at DESC
    LIMIT ?
    """
    params.append(limit)

    cursor.execute(sql, params)
    results = [dict(row) for row in cursor.fetchall()]
    conn.close()
    return results

def semantic_search(query_text: str, top_k: int = 5) -> List[Dict[str, Any]]:
    """Performs semantic vector search returning matching document IDs and similarity scores."""
    if not CHROMA_AVAILABLE or collection is None:
        return []

    try:
        results = collection.query(query_texts=[query_text], n_results=top_k)
        items: List[Dict[str, Any]] = []
        if results and "ids" in results and len(results["ids"]) > 0:
            for idx, doc_id in enumerate(results["ids"][0]):
                distance = results["distances"][0][idx] if "distances" in results and results["distances"] else 0.0
                meta = results["metadatas"][0][idx] if "metadatas" in results and results["metadatas"] else {}
                # Convert distance to similarity score
                similarity = max(0.0, 1.0 - (distance / 2.0))
                items.append({
                    "document_id": doc_id,
                    "similarity_score": round(similarity, 4),
                    "metadata": meta
                })
        return items
    except Exception as e:
        logger.error(f"Semantic search query error: {e}")
        return []

STOP_WORDS = set("a an and any are for from find get give i in is list me my of on or please search show the to with what which".split())

def text_search(query: str, limit: int = 50, db_path: Optional[str] = None) -> List[str]:
    """Document ids that share words with the query, most relevant first. Word endings are ignored."""
    words = [w for w in re.findall(r"\w+", query.lower()) if w not in STOP_WORDS]
    if not words:
        return []
    conn = get_db_connection(db_path)
    try:
        rows = conn.execute(
            "SELECT document_id FROM documents_fts WHERE documents_fts MATCH ? ORDER BY bm25(documents_fts) LIMIT ?",
            (" OR ".join(f'"{w}"' for w in words), limit)).fetchall()
    finally:
        conn.close()
    return [r["document_id"] for r in rows]

def hybrid_search(
    query: Optional[str] = None,
    status: Optional[str] = None,
    supplier: Optional[str] = None,
    limit: int = 20,
    db_path: Optional[str] = None
) -> List[Dict[str, Any]]:
    """
    Merges exact matches, full-text ranking and, when ChromaDB is installed, meaning-based matches.
    Each list votes by rank, so a document that several methods agree on comes first.
    """
    query = (query or "").strip()
    exact = keyword_search(query_term=query or None, status=status, supplier=supplier, db_path=db_path, limit=limit)
    if not query:
        return exact

    votes: Dict[str, float] = {}
    for ranking, weight in (
        ([r["id"] for r in exact], 2.0),
        (text_search(query, limit * 3, db_path), 1.0),
        ([m["document_id"] for m in semantic_search(query, limit * 3) if m["similarity_score"] > 0.3], 1.0),
    ):
        for rank, doc_id in enumerate(ranking):
            votes[doc_id] = votes.get(doc_id, 0.0) + weight / (10 + rank)

    found = {r["id"]: r for r in exact}
    missing = [d for d in votes if d not in found]
    if missing:
        found.update({r["id"]: r for r in keyword_search(status=status, supplier=supplier, db_path=db_path, limit=len(missing), ids=missing)})
    best = max(votes.values(), default=1.0)
    results = [{**row, "search_score": round(votes[doc_id] / best, 4)} for doc_id, row in found.items()]
    return sorted(results, key=lambda r: r["search_score"], reverse=True)[:limit]

def remove_vector(document_id: str):
    if CHROMA_AVAILABLE and collection is not None:
        try:
            collection.delete(ids=[document_id])
        except Exception as e:
            logger.error(f"Failed to remove document {document_id} from vector store: {e}")
