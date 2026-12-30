# Dashboard models (S2-17):
#
#   project_capabilities – status and validation % of each capability (workspace) in a project
#   project_metrics      – the dashboard Key Metrics (e.g. EVIDENCE_COVERAGE_PCT)
#
# The tables come from the team lead's Database Design v2 script
# (s2tech_schema_FOR_ALEMBIC_57tables_postgresql.sql), run on each database by hand -
# there is no migration for them in the repo. Keep these classes in step with that script.
# updated_at is kept current by the set_updated_at() trigger in the script.

from extensions import db
from app.core.models import _in_list, _updated_at

# Codes (the UI maps codes to labels).
CAPABILITY_STATUSES = ("NOT_STARTED", "STARTED", "IN_PROGRESS", "CERTIFIED")
METRIC_UNITS = ("PERCENT", "COUNT", "HOURS", "USD", "TEXT")


class ProjectCapability(db.Model):
    __tablename__ = "project_capabilities"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(db.BigInteger, db.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    capability_id = db.Column(db.BigInteger, db.ForeignKey("capabilities.id"), nullable=False)
    status = db.Column(db.String(20), nullable=False, server_default="NOT_STARTED")
    progress_pct = db.Column(db.Numeric(5, 2), nullable=False, server_default="0")   # % Complete
    validation_pct = db.Column(db.Numeric(5, 2))                                      # Validation column
    started_at = db.Column(db.DateTime(timezone=True))
    certified_at = db.Column(db.DateTime(timezone=True))
    updated_by = db.Column(db.BigInteger, db.ForeignKey("users.id"))
    updated_at = _updated_at()
    in_scope = db.Column(db.Boolean, nullable=False, server_default=db.true())       # FALSE = Out of Scope

    capability = db.relationship("Capability")

    __table_args__ = (
        db.CheckConstraint(_in_list("status", CAPABILITY_STATUSES), name="ck_project_capabilities_status"),
        db.UniqueConstraint(
            "project_id", "capability_id", name="uq_project_capabilities_project_id_capability_id"
        ),
    )


class ProjectMetric(db.Model):
    __tablename__ = "project_metrics"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(db.BigInteger, db.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    metric_key = db.Column(db.String(60), nullable=False)          # e.g. EVIDENCE_COVERAGE_PCT
    value_numeric = db.Column(db.Numeric(14, 2))
    value_text = db.Column(db.String(100))
    unit = db.Column(db.String(10), nullable=False)
    as_of = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())  # 'Last updated'
    updated_by = db.Column(db.BigInteger, db.ForeignKey("users.id"))

    __table_args__ = (
        db.CheckConstraint(_in_list("unit", METRIC_UNITS), name="ck_project_metrics_unit"),
        db.UniqueConstraint("project_id", "metric_key", name="uq_project_metrics_project_id_metric_key"),
    )

    @property
    def value(self):
        """The number (as a float) or, for TEXT metrics, the text."""
        return float(self.value_numeric) if self.value_numeric is not None else self.value_text
