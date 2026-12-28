#!/usr/bin/env python3
"""Validador determinístico da arquitetura documental do Canário 1.0 (GOV-DOC-005)."""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

REQUIRED_KEYS = {
    "doc_id",
    "title",
    "status",
    "normative",
    "owner_scope",
    "depends_on",
    "last_updated",
}
VALID_STATUSES = {"draft", "approved", "superseded"}
CR_VALID_STATUSES = {"proposed", "approved", "verified", "rejected"}
CR_VALID_LEVELS = {"1", "2", "3"}
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
DOC_ID_RE = re.compile(r"^([A-Z]+)-\d{3}$")
FENCED_CODE_RE = re.compile(r"^```.*?^```", re.MULTILINE | re.DOTALL)
MD_LINK_RE = re.compile(r"\[(?:[^\[\]]|`[^`]*`)*\]\(([^)]+)\)")
MODULARITY_WARN_LINES = 350


def parse_frontmatter(path: Path, errors: list[str]) -> dict[str, object] | None:
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        errors.append(f"{path}: cabeçalho YAML Frontmatter ausente (GOV-DOC-002).")
        return None

    end_idx = None
    for idx in range(1, len(lines)):
        if lines[idx].strip() == "---":
            end_idx = idx
            break
    if end_idx is None:
        errors.append(f"{path}: fechamento '---' do YAML Frontmatter não encontrado.")
        return None

    data: dict[str, object] = {}
    current_list_key: str | None = None
    for raw_line in lines[1:end_idx]:
        stripped = raw_line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if stripped.startswith("- ") and current_list_key is not None:
            item = stripped[2:].strip().strip("'\"")
            cast_list = data.setdefault(current_list_key, [])
            if isinstance(cast_list, list):
                cast_list.append(item)
            continue

        current_list_key = None
        if ":" not in raw_line:
            errors.append(f"{path}: linha YAML inválida no cabeçalho: '{raw_line}'.")
            continue
        key, val = raw_line.split(":", 1)
        key = key.strip()
        val = val.strip()
        if val == "":
            data[key] = []
            current_list_key = key
        elif val.startswith("[") and val.endswith("]"):
            inner = val[1:-1].strip()
            items = [
                part.strip().strip("'\"")
                for part in inner.split(",")
                if part.strip()
            ]
            data[key] = items
        else:
            data[key] = val.strip("'\"")
    return data


def parse_index_tables(
    index_path: Path, errors: list[str]
) -> tuple[dict[str, dict[str, str]], set[str], bool]:
    text = index_path.read_text(encoding="utf-8")
    has_live_state = "## 1. Estado Vivo do Planejamento" in text

    catalog: dict[str, dict[str, str]] = {}
    prefixes: set[str] = set()

    catalog_row_re = re.compile(
        r"^\|\s*`([A-Z]+-\d{3})`\s*\|\s*\[`([^`]+)`\]\(([^)]+)\)\s*\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|"
    )
    prefix_row_re = re.compile(r"^\|\s*`([A-Z]+)-\*`\s*\|")

    for line in text.splitlines():
        m_cat = catalog_row_re.match(line.strip())
        if m_cat:
            doc_id, display_path, rel_link, status, normative, owner_scope = (
                m_cat.groups()
            )
            if doc_id in catalog:
                errors.append(
                    f"docs/INDEX.md: doc_id '{doc_id}' duplicado na tabela de catálogo."
                )
            catalog[doc_id] = {
                "display_path": display_path,
                "rel_link": rel_link,
                "status": status,
                "normative": normative,
                "owner_scope": owner_scope,
            }
            continue

        m_pref = prefix_row_re.match(line.strip())
        if m_pref:
            prefixes.add(m_pref.group(1))

    return catalog, prefixes, has_live_state


def check_markdown_links(repo_root: Path, md_files: list[Path], errors: list[str]) -> None:
    for md_file in md_files:
        content = md_file.read_text(encoding="utf-8")
        cleaned = FENCED_CODE_RE.sub("", content)
        for match in MD_LINK_RE.finditer(cleaned):
            raw_target = match.group(1).strip()
            if (
                not raw_target
                or raw_target.startswith(("#", "http://", "https://", "mailto:"))
            ):
                continue
            target_path_str = raw_target.split("#", 1)[0].strip()
            if not target_path_str:
                continue
            resolved = (md_file.parent / target_path_str).resolve()
            if not resolved.exists():
                rel_src = md_file.relative_to(repo_root)
                errors.append(
                    f"{rel_src}: link relativo quebrado para '{raw_target}'."
                )


def compute_impact(
    target_id: str, docs_meta: dict[str, dict[str, object]]
) -> list[str]:
    reverse_deps: dict[str, list[str]] = {doc_id: [] for doc_id in docs_meta}
    for doc_id, meta in docs_meta.items():
        deps = meta.get("depends_on", [])
        if isinstance(deps, list):
            for dep in deps:
                if dep in reverse_deps:
                    reverse_deps[dep].append(doc_id)

    visited: list[str] = []
    queue = list(reverse_deps.get(target_id, []))
    while queue:
        curr = queue.pop(0)
        if curr not in visited:
            visited.append(curr)
            queue.extend(reverse_deps.get(curr, []))
    return visited


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Valida metadados, índice, links e dependências da documentação."
    )
    parser.add_argument(
        "--strict-approved",
        action="store_true",
        help="Reprova qualquer documento com status 'draft' ou CR em 'proposed' (obrigatório para PRs/merges em main).",
    )
    parser.add_argument(
        "--impact",
        metavar="DOC_ID",
        help="Lista documentos que dependem direta ou transitivamente de DOC_ID.",
    )
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    docs_dir = repo_root / "docs"
    index_path = docs_dir / "INDEX.md"

    errors: list[str] = []
    warnings: list[str] = []

    if not index_path.exists():
        print("ERRO: docs/INDEX.md não encontrado.", file=sys.stderr)
        return 1

    catalog, registered_prefixes, has_live_state = parse_index_tables(index_path, errors)
    if not has_live_state:
        errors.append(
            "docs/INDEX.md: seção obrigatória '## 1. Estado Vivo do Planejamento' ausente (GOV-DOC-005)."
        )

    doc_files = sorted(docs_dir.rglob("*.md"))
    docs_meta: dict[str, dict[str, object]] = {}
    cr_meta: dict[str, dict[str, object]] = {}
    path_to_doc_id: dict[Path, str] = {}

    for doc_file in doc_files:
        rel_path = doc_file.relative_to(repo_root)
        is_cr = doc_file.parent.name == "changes"
        line_count = len(doc_file.read_text(encoding="utf-8").splitlines())
        if line_count > MODULARITY_WARN_LINES:
            warnings.append(
                f"{rel_path}: possui {line_count} linhas (acima da faixa modular recomendada de ~200-350 linhas em GOV-DOC-003)."
            )

        meta = parse_frontmatter(doc_file, errors)
        if meta is None:
            continue

        missing = REQUIRED_KEYS - set(meta.keys())
        if missing:
            errors.append(
                f"{rel_path}: chaves ausentes no Frontmatter: {sorted(missing)}."
            )
            continue

        if doc_file.parent.name == "decisions" and "superseded_by" not in meta:
            errors.append(
                f"{rel_path}: ADRs devem declarar a chave 'superseded_by' (GOV-DOC-002)."
            )

        if is_cr:
            change_level = str(meta.get("change_level", ""))
            if change_level not in CR_VALID_LEVELS:
                errors.append(
                    f"{rel_path}: CR deve declarar 'change_level' válido ({sorted(CR_VALID_LEVELS)}, atual: '{change_level}')."
                )

        doc_id = str(meta["doc_id"])
        m_id = DOC_ID_RE.match(doc_id)
        if not m_id:
            errors.append(
                f"{rel_path}: doc_id '{doc_id}' fora do formato '<PREFIX-NNN>'."
            )
        else:
            prefix = m_id.group(1)
            if is_cr and prefix != "CR":
                errors.append(
                    f"{rel_path}: arquivos em docs/changes/ devem usar prefixo 'CR-NNN' (atual: '{doc_id}')."
                )
            elif prefix not in registered_prefixes:
                errors.append(
                    f"{rel_path}: prefixo '{prefix}-*' de '{doc_id}' não está registrado em docs/INDEX.md."
                )

        if doc_id in docs_meta or doc_id in cr_meta:
            other = (docs_meta.get(doc_id) or cr_meta.get(doc_id) or {}).get("_path")
            errors.append(
                f"{rel_path}: doc_id '{doc_id}' duplicado (já usado em {other})."
            )
            continue

        status = str(meta["status"])
        if is_cr:
            if status not in CR_VALID_STATUSES:
                errors.append(
                    f"{rel_path}: status '{status}' inválido para CR (esperado: {sorted(CR_VALID_STATUSES)})."
                )
            if args.strict_approved and status == "proposed":
                errors.append(
                    f"{rel_path} ({doc_id}): ainda está com 'status: proposed' (bloqueado em modo --strict-approved para main)."
                )
        else:
            if status not in VALID_STATUSES:
                errors.append(
                    f"{rel_path}: status '{status}' inválido (esperado: {sorted(VALID_STATUSES)})."
                )
            if args.strict_approved and status == "draft":
                errors.append(
                    f"{rel_path} ({doc_id}): ainda está com 'status: draft' (bloqueado em modo --strict-approved para main)."
                )

        normative = str(meta["normative"]).lower()
        if normative not in {"true", "false"}:
            errors.append(
                f"{rel_path}: campo 'normative' deve ser 'true' ou 'false' (atual: '{meta['normative']}')."
            )
        elif is_cr and normative != "false":
            errors.append(
                f"{rel_path} ({doc_id}): registros em docs/changes/ devem ter 'normative: false' (GOV-SCM-001)."
            )

        last_updated = str(meta["last_updated"])
        if not DATE_RE.match(last_updated):
            errors.append(
                f"{rel_path}: campo 'last_updated' ('{last_updated}') deve usar YYYY-MM-DD."
            )

        if not isinstance(meta["depends_on"], list):
            errors.append(f"{rel_path}: campo 'depends_on' deve ser uma lista YAML.")

        meta["_path"] = str(rel_path)
        meta["_normative_str"] = normative
        if is_cr:
            cr_meta[doc_id] = meta
        else:
            docs_meta[doc_id] = meta
            path_to_doc_id[doc_file.resolve()] = doc_id

    # Verifica paridade 1:1 entre docs/**/*.md e docs/INDEX.md
    for doc_id, meta in docs_meta.items():
        rel_path_str = str(meta["_path"])
        if doc_id not in catalog:
            errors.append(
                f"{rel_path_str} ({doc_id}): documento não está indexado em docs/INDEX.md."
            )
            continue
        cat_entry = catalog[doc_id]
        if cat_entry["display_path"] != rel_path_str:
            errors.append(
                f"docs/INDEX.md ({doc_id}): caminho exibido '{cat_entry['display_path']}' difere de '{rel_path_str}'."
            )
        resolved_cat = (index_path.parent / cat_entry["rel_link"]).resolve()
        if path_to_doc_id.get(resolved_cat) != doc_id:
            errors.append(
                f"docs/INDEX.md ({doc_id}): link '{cat_entry['rel_link']}' não aponta para '{rel_path_str}'."
            )
        if cat_entry["status"] != str(meta["status"]):
            errors.append(
                f"docs/INDEX.md ({doc_id}): status '{cat_entry['status']}' diverge do arquivo ('{meta['status']}')."
            )
        if cat_entry["normative"] != str(meta["_normative_str"]):
            errors.append(
                f"docs/INDEX.md ({doc_id}): normative '{cat_entry['normative']}' diverge do arquivo ('{meta['_normative_str']}')."
            )
        if cat_entry["owner_scope"] != str(meta["owner_scope"]):
            errors.append(
                f"docs/INDEX.md ({doc_id}): owner_scope '{cat_entry['owner_scope']}' diverge do arquivo ('{meta['owner_scope']}')."
            )

    for cat_doc_id in catalog:
        if cat_doc_id not in docs_meta:
            errors.append(
                f"docs/INDEX.md: entrada '{cat_doc_id}' aponta para documento inexistente."
            )

    # Verifica integridade do grafo depends_on (documentos canônicos e CRs)
    all_known_ids = set(docs_meta.keys()) | set(cr_meta.keys())
    for doc_id, meta in [*docs_meta.items(), *cr_meta.items()]:
        deps = meta.get("depends_on", [])
        if isinstance(deps, list):
            for dep in deps:
                if dep == doc_id:
                    errors.append(f"{meta['_path']} ({doc_id}): auto-dependência inválida em depends_on.")
                elif dep not in all_known_ids:
                    errors.append(
                        f"{meta['_path']} ({doc_id}): dependência '{dep}' em depends_on não existe como doc_id."
                    )

    # Verifica links relativos em README.md, AGENTS.md, docs/**/*.md e .agents/skills/**/*.md
    all_md_to_check: list[Path] = []
    for root_md in (repo_root / "README.md", repo_root / "AGENTS.md"):
        if root_md.exists():
            all_md_to_check.append(root_md)
    all_md_to_check.extend(doc_files)
    skills_dir = repo_root / ".agents" / "skills"
    if skills_dir.exists():
        all_md_to_check.extend(sorted(skills_dir.rglob("*.md")))

    check_markdown_links(repo_root, all_md_to_check, errors)

    # Verifica proibição de estado duplicado no README.md (DRY)
    readme_path = repo_root / "README.md"
    if readme_path.exists():
        readme_text = readme_path.read_text(encoding="utf-8")
        if "Bloco atual:" in readme_text:
            errors.append(
                "README.md: contém 'Bloco atual:' hardcoded (violação de DRY — estado vivo pertence exclusivamente a docs/INDEX.md)."
            )

    if args.impact:
        if args.impact not in docs_meta:
            print(
                f"ERRO: doc_id '{args.impact}' não encontrado no catálogo.",
                file=sys.stderr,
            )
            return 1
        impacted = compute_impact(args.impact, docs_meta)
        print(f"Análise de impacto para {args.impact}:")
        if not impacted:
            print("  Nenhum documento depende atualmente deste artefato.")
        else:
            for imp_id in impacted:
                print(f"  -> {imp_id} ({docs_meta[imp_id]['_path']})")

    for warn in warnings:
        print(f"AVISO: {warn}")

    if errors:
        print(
            f"\nFALHA NA VALIDAÇÃO DOCUMENTAL ({len(errors)} erro(s)):",
            file=sys.stderr,
        )
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    mode_label = "strict-approved" if args.strict_approved else "branch-draft-allowed"
    print(
        f"OK: {len(docs_meta)} documentos canônicos e {len(all_md_to_check)} arquivos Markdown validados com sucesso ({mode_label})."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
