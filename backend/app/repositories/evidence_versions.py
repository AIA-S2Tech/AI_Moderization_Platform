# Versions of an evidence item (S3-10).
#
# Every version is its own evidence_items row; supersedes_id points to the version before
# it. So v1.0 ← v1.1 ← v1.2 is a chain, and the first version is its root.
#
# The database numbers every ROW (code_no, display_id), so v1.1 gets a number of its own.
# The design shows one ID for all versions of an item (EV-001 v1.0, EV-001 v1.1), so the
# API shows the root's display_id for the whole chain. Use these helpers wherever an
# evidence ID is shown - not evidence.display_id.

from extensions import db
from app.repositories.models import EvidenceItem


def version_chain(project_id, name="evidence_chain"):
    """CTE with one row per evidence row of the project: id, root_id, root_no, display_id
    (the last two are the root's). Two chains in one query need different names."""
    first = (
        db.select(
            EvidenceItem.id.label("id"),
            EvidenceItem.id.label("root_id"),
            EvidenceItem.code_no.label("root_no"),
            EvidenceItem.display_id.label("display_id"),
        )
        .where(EvidenceItem.project_id == project_id, EvidenceItem.supersedes_id.is_(None))
        .cte(name, recursive=True)
    )
    later = db.select(EvidenceItem.id, first.c.root_id, first.c.root_no, first.c.display_id).join(
        first, EvidenceItem.supersedes_id == first.c.id
    )
    return first.union_all(later)


def latest_version_ids(project_id):
    """Select of the newest version's id of every item (deleted versions are left out)."""
    chain = version_chain(project_id, name="latest_chain")
    return (
        db.select(db.func.max(chain.c.id))
        .join(EvidenceItem, EvidenceItem.id == chain.c.id)
        .where(EvidenceItem.deleted_at.is_(None))
        .group_by(chain.c.root_id)
    )


def display_ids(project_id, evidence_ids):
    """{evidence id: "EV-001"} for the given rows."""
    if not evidence_ids:
        return {}
    chain = version_chain(project_id)
    rows = db.session.execute(db.select(chain.c.id, chain.c.display_id).where(chain.c.id.in_(evidence_ids)))
    return {row.id: row.display_id for row in rows}


def item_versions(evidence):
    """All versions of this item that are not deleted, newest first."""
    chain = version_chain(evidence.project_id)
    root = db.select(chain.c.root_id).where(chain.c.id == evidence.id).scalar_subquery()
    return (
        EvidenceItem.query.join(chain, chain.c.id == EvidenceItem.id)
        .filter(chain.c.root_id == root, EvidenceItem.deleted_at.is_(None))
        .order_by(EvidenceItem.id.desc())
        .all()
    )


def lock_items(project_id, evidence_ids):
    """Lock all versions of these items until the transaction ends, so that two uploads cannot
    both become "the next version" and two reviews cannot decide at the same time.
    Returns {evidence id: id of the item's first version}."""
    chain = version_chain(project_id)
    rows = db.session.execute(db.select(chain.c.id, chain.c.root_id).where(chain.c.id.in_(evidence_ids)))
    roots = {row.id: row.root_id for row in rows}
    versions = db.select(chain.c.id).where(chain.c.root_id.in_(set(roots.values())))
    # Always in id order, so that two requests cannot wait for each other.
    db.session.execute(
        db.select(EvidenceItem.id).where(EvidenceItem.id.in_(versions)).order_by(EvidenceItem.id).with_for_update()
    )
    return roots
