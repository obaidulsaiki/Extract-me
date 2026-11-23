---
name: zoo-skills
description: "Zoo Code multi-agent workflows, skills discovery, and mode alignment. Use when configuring, referencing, or executing Zoo Code / Roo Code modes (Architect, Code, Ask, Debug) and resolving skills from .zoo/skills or .agents/skills."
metadata:
  version: "1.0.0000"
---

# Zoo Code Skills & Multi-Agent Compatibility

Zoo Code is an open-source autonomous coding assistant and multi-agent development environment derived from Roo Code.

## Skill Resolution Architecture
Zoo Code discovers skills in the following order:
1. Workspace root `.zoo/skills/<skill-name>/SKILL.md`
2. Workspace root `.agents/skills/<skill-name>/SKILL.md`
3. Global user root `~/.zoo/skills/<skill-name>/SKILL.md`
4. Global user root `~/.agents/skills/<skill-name>/SKILL.md`

## Modes & Execution Standards
- **Architect Mode**: High-level system design, technical requirements specification, and task breakdown.
- **Code Mode**: Surgical edits, component creation, refactoring, and local tests.
- **Ask Mode**: Read-only codebase interrogation, architectural queries, and pattern discovery.
- **Debug Mode**: Scientific defect isolation, reproducing test cases, hypothesis testing, and minimal diff fixes.

When executing alongside Antigravity and GSD, maintain unified task contracts, adhere to the defined design tokens, and enforce strict evidence verification before task completion.

