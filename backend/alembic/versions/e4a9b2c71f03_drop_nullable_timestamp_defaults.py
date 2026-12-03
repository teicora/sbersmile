from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "e4a9b2c71f03"
down_revision: Union[str, None] = "a5c1d7e93f20"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

NULLABLE_TIMESTAMP_COLUMNS = (
    ("event_outbox", "published_at"),
    ("users", "last_smile_at"),
    ("user_achievements", "unlocked_at"),
)


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table, column in NULLABLE_TIMESTAMP_COLUMNS:
            bind.execute(
                sa.text(f"ALTER TABLE {table} ALTER COLUMN {column} DROP DEFAULT")
            )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table, column in NULLABLE_TIMESTAMP_COLUMNS:
            bind.execute(
                sa.text(f"ALTER TABLE {table} ALTER COLUMN {column} SET DEFAULT now()")
            )
