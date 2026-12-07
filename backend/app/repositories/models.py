# Repository models: Evidence, Working / Generated Artifact and Certified Knowledge
# repositories, matching the team lead's Database Design v2 script
# (s2tech_schema_FOR_ALEMBIC_57tables_postgresql.sql, run on each database by hand -
# there is no migration for these tables in the repo). Keep in step with that script.
#
#   lookup_values             – dropdown lists (evidence type, source, classification, artifact type)
#   files                     – one row per stored file (the bytes live in storage, never in PostgreSQL)
#   evidence_items            – source evidence; the file is never changed, a new version is a new row
#   evidence_capabilities     – which workspaces an evidence item belongs to
#   artifact_folders          – folders in the Artifact Repository ("+ New Folder")
#   artifacts                 – AI-generated and practitioner working artifacts
#   artifact_versions         – every version of an artifact (each version is a file)
#   artifact_status_history   – every status change (the validation trail)
#   artifact_evidence_links   – which evidence an artifact was built from
#   certified_items           – an exact artifact version that passed validation, with a frozen file copy
#   certified_item_approvals  – approvers recorded for a certified item
#   certified_item_sources    – which evidence a certified item is based on
#
# Columns hold codes (IN_REVIEW, SOURCE_CODE, …); the labels shown in the UI come from
# lookup_values or the *_LABELS maps below. Defaults, timestamps and the rules on stored
# files (immutable once AVAILABLE, certified copies never deleted) are enforced by the
# database - see the script's triggers.
#
# Not modelled yet: artifacts.action_run_id (→ action_runs) is a plain column until the
# action run model exists.

from sqlalchemy.dialects.postgresql import JSONB

from extensions import db
from app.core.models import _created_at, _in_list, _updated_at

# ── Codes ───────────────────────────────────────────────────────────────
# lookup_values categories
EVIDENCE_TYPE = "EVIDENCE_TYPE"
EVIDENCE_SOURCE = "EVIDENCE_SOURCE"
CLASSIFICATION = "CLASSIFICATION"
ARTIFACT_TYPE = "ARTIFACT_TYPE"

FILE_REPOSITORY_TYPES = ("EVIDENCE", "ARTIFACT", "CERTIFIED", "OTHER")
FILE_STORAGE_PROVIDERS = ("LOCAL", "DO_SPACES", "S3", "AZURE_BLOB", "GCS")
FILE_UPLOAD_STATUSES = ("PENDING", "AVAILABLE", "FAILED", "DELETED")
FILE_INTEGRITY_RESULTS = ("OK", "MISMATCH", "MISSING")

EVIDENCE_STATUS_LABELS = {
    "IN_REVIEW": "In Review",
    "PENDING_SME": "Pending SME",
    "VALIDATED": "Validated",
    "REJECTED": "Rejected",
}
ARTIFACT_ORIGINS = ("AI_GENERATED", "PRACTITIONER")
ARTIFACT_STATUS_LABELS = {
    "DRAFT": "Draft",
    "GENERATED": "Generated",
    "IN_REVIEW": "In Review",
    "PENDING_SME": "Pending SME",
    "REVISED": "Revised",
    "READY_FOR_CERTIFICATION": "Ready for Certification",
    "CERTIFIED": "Certified",
    "REJECTED": "Rejected",
}
CERTIFIED_STATUS_LABELS = {
    "CERTIFIED": "Certified",
    "DECISION_READY": "Decision Ready",
    "SUPERSEDED": "Superseded",
}
APPROVAL_ROLES = ("PRACTITIONER_LEAD", "SME", "CLIENT_APPROVER")


class LookupValue(db.Model):
    """Dropdown values the admin can change without a release."""

    __tablename__ = "lookup_values"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    category = db.Column(db.String(40), nullable=False)            # EVIDENCE_TYPE, EVIDENCE_SOURCE, …
    code = db.Column(db.String(40), nullable=False)                # stored in other tables, e.g. SOURCE_CODE
    label = db.Column(db.String(100), nullable=False)              # shown in the UI, e.g. Source Code
    sort_order = db.Column(db.Integer, nullable=False, server_default="0")
    is_active = db.Column(db.Boolean, nullable=False, server_default=db.true())

    __table_args__ = (
        db.UniqueConstraint("category", "code", name="uq_lookup_values_category_code"),
    )

    @classmethod
    def labels(cls, *categories):
        """{category: {code: label}} for the given categories (active and inactive,
        so old rows still show their label)."""
        rows = cls.query.filter(cls.category.in_(categories)).all()
        result = {category: {} for category in categories}
        for row in rows:
            result[row.category][row.code] = row.label
        return result

    @classmethod
    def active_codes(cls, category):
        rows = cls.query.filter_by(category=category, is_active=True).order_by(cls.sort_order)
        return [row.code for row in rows]


class File(db.Model):
    """One stored file. PostgreSQL keeps the pointer and the facts; the bytes are in storage."""

    __tablename__ = "files"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(db.BigInteger, db.ForeignKey("projects.id"), nullable=False, index=True)
    original_name = db.Column(db.String(255), nullable=False)       # name as uploaded
    extension = db.Column(db.String(20), nullable=False)           # zip, pdf, docx …
    mime_type = db.Column(db.String(150), nullable=False)
    size_bytes = db.Column(db.BigInteger, nullable=False)
    sha256 = db.Column(db.CHAR(64), nullable=False, index=True)    # proves the file is unchanged
    storage_provider = db.Column(db.String(20), nullable=False, server_default="LOCAL")
    storage_key = db.Column(db.String(500), nullable=False, unique=True)  # never shown to users
    uploaded_by = db.Column(db.BigInteger, db.ForeignKey("users.id"), nullable=False)
    uploaded_at = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())
    repository_type = db.Column(db.String(20), nullable=False)     # EVIDENCE, ARTIFACT, CERTIFIED, OTHER
    storage_container = db.Column(db.String(100))                  # bucket / Space; NULL for LOCAL
    storage_etag = db.Column(db.String(100))
    storage_version_id = db.Column(db.String(100))
    upload_status = db.Column(db.String(20), nullable=False, server_default="AVAILABLE")
    verified_at = db.Column(db.DateTime(timezone=True))
    integrity_checked_at = db.Column(db.DateTime(timezone=True))
    integrity_result = db.Column(db.String(10))
    deleted_at = db.Column(db.DateTime(timezone=True))
    deleted_by = db.Column(db.BigInteger, db.ForeignKey("users.id"))

    __table_args__ = (
        db.CheckConstraint(_in_list("repository_type", FILE_REPOSITORY_TYPES), name="ck_files_repository_type"),
        db.CheckConstraint(_in_list("storage_provider", FILE_STORAGE_PROVIDERS), name="ck_files_storage_provider"),
        db.CheckConstraint(_in_list("upload_status", FILE_UPLOAD_STATUSES), name="ck_files_upload_status"),
        db.CheckConstraint(_in_list("integrity_result", FILE_INTEGRITY_RESULTS), name="ck_files_integrity_result"),
    )


# Workspaces an evidence item is tagged with (many-to-many).
evidence_capabilities = db.Table(
    "evidence_capabilities",
    db.Column("evidence_id", db.BigInteger, db.ForeignKey("evidence_items.id", ondelete="CASCADE"), primary_key=True),
    db.Column("capability_id", db.BigInteger, db.ForeignKey("capabilities.id"), primary_key=True, index=True),
)


class EvidenceItem(db.Model):
    """Source evidence in the Evidence Repository (soft delete only)."""

    __tablename__ = "evidence_items"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(db.BigInteger, db.ForeignKey("projects.id"), nullable=False)
    file_id = db.Column(db.BigInteger, db.ForeignKey("files.id"), nullable=False, index=True)
    name = db.Column(db.String(255), nullable=False)               # display name (defaults to the file name)
    evidence_type = db.Column(db.String(40), nullable=False)       # lookup EVIDENCE_TYPE
    source = db.Column(db.String(40), nullable=False)              # lookup EVIDENCE_SOURCE
    classification = db.Column(db.String(40), nullable=False, server_default="CONFIDENTIAL")
    version_label = db.Column(db.String(20), nullable=False, server_default="v1.0")
    status = db.Column(db.String(20), nullable=False, server_default="IN_REVIEW")
    description = db.Column(db.Text)
    metadata_ = db.Column("metadata", JSONB)                     # `metadata` is reserved by SQLAlchemy
    supersedes_id = db.Column(db.BigInteger, db.ForeignKey("evidence_items.id"))
    uploaded_by = db.Column(db.BigInteger, db.ForeignKey("users.id"), nullable=False)
    validated_by = db.Column(db.BigInteger, db.ForeignKey("users.id"))
    validated_at = db.Column(db.DateTime(timezone=True))
    created_at = _created_at()
    updated_at = _updated_at()
    deleted_at = db.Column(db.DateTime(timezone=True))             # soft delete
    deleted_by = db.Column(db.BigInteger, db.ForeignKey("users.id"))

    file = db.relationship("File")
    capabilities = db.relationship("Capability", secondary=evidence_capabilities, order_by="Capability.sequence_no")

    __table_args__ = (
        db.CheckConstraint(_in_list("status", EVIDENCE_STATUS_LABELS), name="ck_evidence_items_status"),
    )


class ArtifactFolder(db.Model):
    __tablename__ = "artifact_folders"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(db.BigInteger, db.ForeignKey("projects.id"), nullable=False)
    capability_id = db.Column(db.BigInteger, db.ForeignKey("capabilities.id"))
    parent_id = db.Column(db.BigInteger, db.ForeignKey("artifact_folders.id"))  # NULL = top level
    name = db.Column(db.String(150), nullable=False)               # unique among siblings (checked by the API)
    created_by = db.Column(db.BigInteger, db.ForeignKey("users.id"), nullable=False)
    created_at = _created_at()
    updated_at = _updated_at()
    deleted_at = db.Column(db.DateTime(timezone=True))

    capability = db.relationship("Capability")
    parent = db.relationship("ArtifactFolder", remote_side=[id])
    artifacts = db.relationship("Artifact", back_populates="folder")


# Traceability: which evidence an artifact was built from (many-to-many).
artifact_evidence_links = db.Table(
    "artifact_evidence_links",
    db.Column("artifact_id", db.BigInteger, db.ForeignKey("artifacts.id", ondelete="CASCADE"), primary_key=True),
    db.Column("evidence_id", db.BigInteger, db.ForeignKey("evidence_items.id"), primary_key=True, index=True),
)


class Artifact(db.Model):
    __tablename__ = "artifacts"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(db.BigInteger, db.ForeignKey("projects.id"), nullable=False)
    capability_id = db.Column(db.BigInteger, db.ForeignKey("capabilities.id"), nullable=False)
    folder_id = db.Column(db.BigInteger, db.ForeignKey("artifact_folders.id"), index=True)
    name = db.Column(db.String(255), nullable=False)
    artifact_type = db.Column(db.String(40), nullable=False)       # lookup ARTIFACT_TYPE
    origin = db.Column(db.String(20), nullable=False)              # AI_GENERATED / PRACTITIONER
    status = db.Column(db.String(30), nullable=False, server_default="GENERATED")
    # Latest version. use_alter: artifacts and artifact_versions point at each other.
    current_version_id = db.Column(
        db.BigInteger, db.ForeignKey("artifact_versions.id", use_alter=True, name="fk_artifacts_current_version_id")
    )
    current_version_label = db.Column(db.String(20), nullable=False, server_default="v0.1")
    owner_id = db.Column(db.BigInteger, db.ForeignKey("users.id"))
    action_run_id = db.Column(db.BigInteger)                       # → action_runs (the AI run that produced it)
    description = db.Column(db.Text)
    created_by = db.Column(db.BigInteger, db.ForeignKey("users.id"), nullable=False)
    created_at = _created_at()
    updated_at = _updated_at()
    deleted_at = db.Column(db.DateTime(timezone=True))             # soft delete
    deleted_by = db.Column(db.BigInteger, db.ForeignKey("users.id"))

    capability = db.relationship("Capability")
    folder = db.relationship("ArtifactFolder", back_populates="artifacts")
    owner = db.relationship("User", foreign_keys=[owner_id])
    versions = db.relationship(
        "ArtifactVersion",
        back_populates="artifact",
        foreign_keys="ArtifactVersion.artifact_id",
        order_by="ArtifactVersion.id",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    current_version = db.relationship("ArtifactVersion", foreign_keys=[current_version_id], post_update=True)
    status_history = db.relationship(
        "ArtifactStatusHistory",
        back_populates="artifact",
        order_by="ArtifactStatusHistory.changed_at",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    evidence = db.relationship("EvidenceItem", secondary=artifact_evidence_links)

    __table_args__ = (
        db.CheckConstraint(_in_list("origin", ARTIFACT_ORIGINS), name="ck_artifacts_origin"),
        db.CheckConstraint(_in_list("status", ARTIFACT_STATUS_LABELS), name="ck_artifacts_status"),
    )


class ArtifactVersion(db.Model):
    __tablename__ = "artifact_versions"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    artifact_id = db.Column(db.BigInteger, db.ForeignKey("artifacts.id", ondelete="CASCADE"), nullable=False)
    version_label = db.Column(db.String(20), nullable=False)       # v0.1, v0.2 …
    file_id = db.Column(db.BigInteger, db.ForeignKey("files.id"))  # required for new versions (DB check)
    content = db.Column(JSONB)                                   # optional small structured summary only
    change_summary = db.Column(db.String(500))
    created_by = db.Column(db.BigInteger, db.ForeignKey("users.id"), nullable=False)
    created_at = _created_at()

    artifact = db.relationship("Artifact", back_populates="versions", foreign_keys=[artifact_id])
    file = db.relationship("File")

    __table_args__ = (
        db.UniqueConstraint("artifact_id", "version_label", name="uq_artifact_versions_artifact_id_version_label"),
    )


class ArtifactStatusHistory(db.Model):
    """Every status change with who, when and why (the validation trail)."""

    __tablename__ = "artifact_status_history"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    artifact_id = db.Column(db.BigInteger, db.ForeignKey("artifacts.id", ondelete="CASCADE"), nullable=False)
    from_status = db.Column(db.String(30))                         # NULL for the first status
    to_status = db.Column(db.String(30), nullable=False)
    comment = db.Column(db.String(1000))
    changed_by = db.Column(db.BigInteger, db.ForeignKey("users.id"), nullable=False)
    changed_at = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())

    artifact = db.relationship("Artifact", back_populates="status_history")


# Traceability: which evidence a certified item is based on (many-to-many).
certified_item_sources = db.Table(
    "certified_item_sources",
    db.Column(
        "certified_item_id", db.BigInteger, db.ForeignKey("certified_items.id", ondelete="CASCADE"), primary_key=True
    ),
    db.Column("evidence_id", db.BigInteger, db.ForeignKey("evidence_items.id"), primary_key=True, index=True),
)


class CertifiedItem(db.Model):
    """Certified knowledge: one exact artifact version that passed validation.
    snapshot_file_id is a frozen CERTIFIED copy of that version's file (same SHA-256)."""

    __tablename__ = "certified_items"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(db.BigInteger, db.ForeignKey("projects.id"), nullable=False)
    capability_id = db.Column(db.BigInteger, db.ForeignKey("capabilities.id"), nullable=False)
    artifact_id = db.Column(db.BigInteger, db.ForeignKey("artifacts.id"), nullable=False, index=True)
    artifact_version_id = db.Column(
        db.BigInteger, db.ForeignKey("artifact_versions.id"), nullable=False, unique=True
    )                                                              # certified once only
    name = db.Column(db.String(255), nullable=False)
    item_type = db.Column(db.String(40), nullable=False)           # lookup ARTIFACT_TYPE
    version_label = db.Column(db.String(20), nullable=False)       # certified version, e.g. v1.0
    status = db.Column(db.String(20), nullable=False, server_default="CERTIFIED")
    certified_at = db.Column(db.DateTime(timezone=True), nullable=False)
    certified_by = db.Column(db.BigInteger, db.ForeignKey("users.id"), nullable=False)
    supersedes_id = db.Column(db.BigInteger, db.ForeignKey("certified_items.id"))
    notes = db.Column(db.Text)
    created_at = _created_at()
    updated_at = _updated_at()
    snapshot_file_id = db.Column(db.BigInteger, db.ForeignKey("files.id"), unique=True)  # required (DB check)

    capability = db.relationship("Capability")
    artifact = db.relationship("Artifact")
    artifact_version = db.relationship("ArtifactVersion")
    snapshot_file = db.relationship("File")
    approvals = db.relationship(
        "CertifiedItemApproval", back_populates="certified_item", cascade="all, delete-orphan", passive_deletes=True
    )
    sources = db.relationship("EvidenceItem", secondary=certified_item_sources)

    __table_args__ = (
        db.CheckConstraint(_in_list("status", CERTIFIED_STATUS_LABELS), name="ck_certified_items_status"),
    )


class CertifiedItemApproval(db.Model):
    __tablename__ = "certified_item_approvals"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    certified_item_id = db.Column(
        db.BigInteger, db.ForeignKey("certified_items.id", ondelete="CASCADE"), nullable=False
    )
    approver_id = db.Column(db.BigInteger, db.ForeignKey("users.id"), nullable=False)
    approval_role = db.Column(db.String(20), nullable=False)       # PRACTITIONER_LEAD, SME, CLIENT_APPROVER
    approved_at = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())
    comments = db.Column(db.String(1000))

    certified_item = db.relationship("CertifiedItem", back_populates="approvals")
    approver = db.relationship("User")

    __table_args__ = (
        db.CheckConstraint(_in_list("approval_role", APPROVAL_ROLES), name="ck_certified_item_approvals_approval_role"),
        db.UniqueConstraint(
            "certified_item_id", "approver_id", name="uq_certified_item_approvals_certified_item_id_approver_id"
        ),
    )
