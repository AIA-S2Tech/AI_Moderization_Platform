# Seed data for the repository tables (Database Design v2).
#
#   flask --app run seed-repositories                    # adds the rows if the project has no seed rows yet
#   flask --app run seed-repositories --reset            # removes the project's seed rows first
#   flask --app run seed-repositories --project-code MMIS --user-id 1
#
# Rows come from seed_data.json – the same items as the frontend mock data
# (frontend/src/mocks/repositories.js), which match the Project Repositories mockup:
# 24 evidence items, 18 working artifacts, 14 certified items with their source evidence.
#
# Needs the lead's DB script to have run (project MMIS, capabilities, lookup values).
# Every row needs a user (uploaded_by / created_by / certified_by); the mock's owner and
# approver display names are not users, so the --user-id user (default: the first user)
# is used for all of them.
#
# Seed files have no bytes behind them: each is a `files` row with a storage_key under
# "seed/" (download returns 404, hasFile is false). Each certified item gets its own source
# artifact (status CERTIFIED) and version, plus the frozen CERTIFIED copy of that version's
# file that the database requires (same SHA-256).
#
# --reset deletes only seed rows (files under seed/p<project id>/) and what hangs off them.
# Stored files cannot be deleted while the files guard trigger is on, so --reset switches
# that one trigger off inside its own transaction - it needs a DB login that owns the
# tables (fine for a local database). Foreign keys stay on: if other tables already point
# at seed rows, the reset stops with an error and nothing is removed.

import hashlib
import json
from datetime import date, datetime, timezone
from pathlib import Path

import click
from flask.cli import with_appcontext
from sqlalchemy import delete, select, text, update

from extensions import db
from app.core.models import Capability, Project
from app.users.models import User
from app.repositories.models import (
    Artifact,
    ArtifactStatusHistory,
    ArtifactVersion,
    CertifiedItem,
    CertifiedItemApproval,
    EvidenceItem,
    File,
    artifact_evidence_links,
    certified_item_sources,
    evidence_capabilities,
)

SEED_FILE = Path(__file__).with_name("seed_data.json")
DEFAULT_PROJECT_CODE = "MMIS"    # the sample project in the lead's script

MIME_TYPES = {
    "zip": "application/zip",
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "vsdx": "application/vnd.ms-visio.drawing",
}


def _midday(value):
    # A plain date from the mock → a UTC timestamp at noon that day.
    return datetime.combine(date.fromisoformat(value), datetime.min.time()).replace(hour=12, tzinfo=timezone.utc)


def _seed_prefix(project_id):
    return f"seed/p{project_id}/"


def _seed_file(project_id, user_id, key, file_name, repository_type, when, sha_source=None):
    """A `files` row with no bytes behind it. sha_source: give two rows the same SHA-256
    (a certified copy must match the artifact version it was copied from)."""
    extension = file_name.rsplit(".", 1)[1].lower() if "." in file_name else ""
    sha256 = hashlib.sha256(f"seed:{project_id}:{sha_source or key}".encode()).hexdigest()
    return File(
        project_id=project_id,
        original_name=file_name,
        extension=extension,
        mime_type=MIME_TYPES.get(extension, "application/octet-stream"),
        size_bytes=1024 * (len(file_name) + 40),      # plausible size for the list
        sha256=sha256,
        storage_provider="LOCAL",
        storage_key=f"{_seed_prefix(project_id)}{repository_type.lower()}/{key}.{extension}",
        repository_type=repository_type,
        upload_status="AVAILABLE",
        verified_at=when,
        uploaded_by=user_id,
        uploaded_at=when,
    )


def clear_seed_rows(project_id):
    """Delete one project's seed rows (and the rows that hang off them)."""
    seed_files = select(File.id).where(File.project_id == project_id, File.storage_key.like(f"{_seed_prefix(project_id)}%"))
    evidence_ids = select(EvidenceItem.id).where(EvidenceItem.file_id.in_(seed_files))
    version_ids = select(ArtifactVersion.id).where(ArtifactVersion.file_id.in_(seed_files))
    artifact_ids = select(ArtifactVersion.artifact_id).where(ArtifactVersion.id.in_(version_ids))
    certified_ids = select(CertifiedItem.id).where(CertifiedItem.snapshot_file_id.in_(seed_files))

    # Materialise the ids first: the deletes below remove the rows these queries read.
    ids = {
        "evidence": db.session.scalars(evidence_ids).all(),
        "artifacts": db.session.scalars(artifact_ids).all(),
        "certified": db.session.scalars(certified_ids).all(),
        "files": db.session.scalars(seed_files).all(),
    }

    db.session.execute(text("ALTER TABLE files DISABLE TRIGGER trg_files_del"))
    db.session.execute(delete(certified_item_sources).where(certified_item_sources.c.certified_item_id.in_(ids["certified"])))
    db.session.execute(delete(CertifiedItemApproval).where(CertifiedItemApproval.certified_item_id.in_(ids["certified"])))
    db.session.execute(delete(CertifiedItem).where(CertifiedItem.id.in_(ids["certified"])))
    db.session.execute(delete(artifact_evidence_links).where(artifact_evidence_links.c.artifact_id.in_(ids["artifacts"])))
    db.session.execute(delete(ArtifactStatusHistory).where(ArtifactStatusHistory.artifact_id.in_(ids["artifacts"])))
    db.session.execute(update(Artifact).where(Artifact.id.in_(ids["artifacts"])).values(current_version_id=None))
    db.session.execute(delete(ArtifactVersion).where(ArtifactVersion.artifact_id.in_(ids["artifacts"])))
    db.session.execute(delete(Artifact).where(Artifact.id.in_(ids["artifacts"])))
    db.session.execute(delete(evidence_capabilities).where(evidence_capabilities.c.evidence_id.in_(ids["evidence"])))
    db.session.execute(delete(EvidenceItem).where(EvidenceItem.id.in_(ids["evidence"])))
    db.session.execute(delete(File).where(File.id.in_(ids["files"])))
    db.session.execute(text("ALTER TABLE files ENABLE TRIGGER trg_files_del"))


def _add_artifact(project_id, user_id, capability, key, name, artifact_type, file_type, version, status, origin, when):
    """An artifact with one version (a seed file) and its first status in the history."""
    artifact = Artifact(
        project_id=project_id,
        capability=capability,
        name=name,
        artifact_type=artifact_type,
        origin=origin,
        status=status,
        current_version_label=version,
        owner_id=user_id,
        created_by=user_id,
        created_at=when,
        updated_at=when,
    )
    file = _seed_file(project_id, user_id, key, f"{name}.{file_type}", "ARTIFACT", when)
    version_row = ArtifactVersion(version_label=version, file=file, created_by=user_id, created_at=when)
    artifact.versions.append(version_row)
    artifact.status_history.append(
        ArtifactStatusHistory(to_status=status, comment="Seed data", changed_by=user_id, changed_at=when)
    )
    db.session.add(artifact)
    db.session.flush()
    artifact.current_version = version_row
    return artifact, version_row, file


def seed_repositories(project_id, user_id):
    """Insert the seed rows for one project. Returns the counts added."""
    data = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    capabilities = {c.code: c for c in Capability.query.all()}

    # 1. Evidence: a files row + an evidence_items row, tagged with its workspace
    evidence_by_key = {}
    for row in data["evidence"]:
        when = _midday(row["date_added"])
        item = EvidenceItem(
            project_id=project_id,
            file=_seed_file(project_id, user_id, row["key"], row["name"], "EVIDENCE", when),
            name=row["name"],
            evidence_type=row["type"],
            source=row["source"],
            classification=row["classification"],
            version_label=row["version"],
            status=row["status"],
            uploaded_by=user_id,
            validated_by=user_id if row["status"] == "VALIDATED" else None,
            validated_at=when if row["status"] == "VALIDATED" else None,
            created_at=when,
            updated_at=when,
        )
        item.capabilities.append(capabilities[row["capability"]])
        db.session.add(item)
        evidence_by_key[row["key"]] = item

    # 2. Working / generated artifacts, each with its current version
    for row in data["artifacts"]:
        _add_artifact(
            project_id, user_id, capabilities[row["capability"]], row["key"], row["name"],
            row["artifact_type"], row["file_type"], row["version"], row["status"], row["origin"],
            _midday(row["last_updated"]),
        )

    # 3. Certified items: source artifact + version, frozen copy, traceability to evidence
    for row in data["certified_items"]:
        when = _midday(row["certified_date"])
        capability = capabilities[row["capability"]]
        artifact, version_row, source_file = _add_artifact(
            project_id, user_id, capability, row["key"], row["name"], row["item_type"],
            row["file_type"], row["version"], "CERTIFIED", "AI_GENERATED", when,
        )
        snapshot = _seed_file(
            project_id, user_id, row["key"], source_file.original_name, "CERTIFIED", when, sha_source=row["key"]
        )
        item = CertifiedItem(
            project_id=project_id,
            capability=capability,
            artifact=artifact,
            artifact_version=version_row,
            snapshot_file=snapshot,
            name=row["name"],
            item_type=row["item_type"],
            version_label=row["version"],
            certified_at=when,
            certified_by=user_id,
            created_at=when,
            updated_at=when,
        )
        item.sources.extend(evidence_by_key[key] for key in row["source_evidence"])
        db.session.add(item)

    db.session.commit()
    return {
        "evidence": len(data["evidence"]),
        "artifacts": len(data["artifacts"]),
        "certified_items": len(data["certified_items"]),
    }


@click.command("seed-repositories")
@click.option("--project-code", default=DEFAULT_PROJECT_CODE, show_default=True, help="Project to seed (projects.code).")
@click.option("--user-id", type=int, help="User recorded as uploader / owner / certifier. Default: the first user.")
@click.option("--reset", is_flag=True, help="Delete the project's seed rows before seeding.")
@with_appcontext
def seed_repositories_command(project_code, user_id, reset):
    """Load the repository seed data (evidence, artifacts, certified items)."""
    project = Project.query.filter_by(code=project_code).first()
    if not project:
        raise click.ClickException(f"No project with code {project_code}. Run the lead's DB script first.")
    user = db.session.get(User, user_id) if user_id else User.query.order_by(User.id).first()
    if not user:
        raise click.ClickException("No user found. Sign up first, or pass --user-id.")

    if reset:
        try:
            clear_seed_rows(project.id)
            db.session.commit()
        except Exception as err:
            db.session.rollback()
            raise click.ClickException(f"Reset failed, nothing was removed: {err}")
        click.echo(f"Removed the seed rows of project {project.code}.")
    elif File.query.filter(File.project_id == project.id, File.storage_key.like(f"{_seed_prefix(project.id)}%")).first():
        click.echo(f"Project {project.code} already has seed rows - nothing added. Use --reset to reload.")
        return

    counts = seed_repositories(project.id, user.id)
    click.echo(
        f"Seeded project {project.code}: {counts['evidence']} evidence, "
        f"{counts['artifacts']} artifacts, {counts['certified_items']} certified items (user {user.id})."
    )
