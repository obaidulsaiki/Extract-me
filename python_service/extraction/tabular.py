"""Reads spreadsheets by column heading, so every row is exact and no AI guess is involved."""
import re
from typing import Any, Dict, List, Optional
from python_service.extraction.normalize import CURRENCY_CODES, normalize_date, parse_amount
from python_service.extraction.schemas import InvoiceRecord, LineItem
from python_service.schemas import TableData

HEADINGS: Dict[str, tuple] = {
    "invoice_number": ("invoicenumber", "invoiceno", "invoicenum", "invoiceid", "invoice", "invnum", "invno", "inv", "billno", "billnumber", "documentno", "reference", "ref"),
    "invoice_date": ("invoicedate", "date", "issuedate", "billdate", "transactiondate", "postingdate"),
    "supplier_name": ("suppliername", "supplier", "vendor", "vendorname", "payee", "seller", "merchant"),
    "customer_name": ("customername", "customer", "client", "clientname", "buyer", "billto"),
    "currency": ("currency", "curr", "ccy"),
    "subtotal": ("subtotal", "netamount", "net", "amountbeforetax"),
    "tax_amount": ("taxamount", "tax", "vat", "vatamount", "gst", "salestax"),
    "total_amount": ("totalamount", "total", "grandtotal", "amount", "grossamount", "gross", "amountdue", "invoicetotal", "invoiceamount"),
    "description": ("description", "itemdescription", "item", "product", "service", "details"),
    "quantity": ("quantity", "qty", "units", "count"),
    "unit_price": ("unitprice", "price", "rate", "unitcost"),
    "total_price": ("totalprice", "linetotal", "lineamount"),
}
_LOOKUP = {alias: field for field, aliases in HEADINGS.items() for alias in aliases}
_AMOUNTS = ("subtotal", "tax_amount", "total_amount")


def _columns(row: List[Any]) -> Dict[str, int]:
    columns: Dict[str, int] = {}
    for index, cell in enumerate(row):
        field = _LOOKUP.get(re.sub(r"[^a-z]", "", str(cell or "").lower()))
        if field and field not in columns:
            columns[field] = index
    return columns


def _is_items(columns: Dict[str, int]) -> bool:
    return "description" in columns and ("quantity" in columns or "unit_price" in columns or "total_price" in columns)


def _is_ledger(columns: Dict[str, int]) -> bool:
    return "total_amount" in columns and ("invoice_number" in columns or "supplier_name" in columns) and not _is_items(columns)


def read_tables(tables: List[TableData]) -> Optional[List[InvoiceRecord]]:
    """Returns one record per invoice row, or None when no sheet has recognisable headings."""
    records: List[InvoiceRecord] = []
    items: List[tuple] = []
    recognised = False

    for table in tables:
        rows = [table.headers, *table.rows]
        # Headings may sit below a title block
        for start, row in enumerate(rows[:15]):
            columns = _columns(row)
            if _is_ledger(columns) or _is_items(columns):
                break
        else:
            continue
        recognised = True

        for offset, row in enumerate(rows[start + 1:], start=start + 2):
            cell = {f: str(row[i]).strip() if i < len(row) and row[i] is not None else "" for f, i in columns.items()}
            number = cell.get("invoice_number") or None
            if _is_items(columns):
                if not cell.get("description"):
                    continue
                quantity = parse_amount(cell.get("quantity")) if cell.get("quantity") else 1.0
                unit = parse_amount(cell.get("unit_price"))
                total = parse_amount(cell.get("total_price") or cell.get("total_amount"))
                if total is None and unit is not None and quantity is not None:
                    total = round(unit * quantity, 4)
                if unit is None and total is not None and quantity:
                    unit = round(total / quantity, 4)
                items.append((number, LineItem(
                    description=cell["description"], quantity=quantity or 0.0, unit_price=unit or 0.0, total_price=total or 0.0)))
                continue

            amounts = {f: parse_amount(cell.get(f)) for f in _AMOUNTS}
            label = (number or cell.get("supplier_name") or "").lower()
            # Skip blank rows and the sheet's own totals row
            if (not number and not cell.get("supplier_name")) or re.match(r"(grand |sub ?)?totals?\b", label):
                continue
            currency = cell.get("currency", "").upper()
            records.append(InvoiceRecord(
                invoice_number=number,
                invoice_date=normalize_date(cell.get("invoice_date")),
                supplier_name=cell.get("supplier_name") or None,
                customer_name=cell.get("customer_name") or None,
                currency=currency if currency in CURRENCY_CODES else None,
                source=f"{table.sheet_or_page}, row {offset}",
                **amounts,
            ))

    if not recognised or not (records or items):
        return None
    if not records:
        # An items-only workbook describes a single invoice
        numbers = {n for n, _ in items if n}
        records = [InvoiceRecord(invoice_number=numbers.pop() if len(numbers) == 1 else None, source=tables[0].sheet_or_page)]
    for number, item in items:
        owner = next((r for r in records if number and r.invoice_number == number), None) or (records[0] if len(records) == 1 else None)
        if owner:
            owner.line_items.append(item)
    return records
