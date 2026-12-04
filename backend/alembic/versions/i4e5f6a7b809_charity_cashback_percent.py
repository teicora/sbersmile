from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "i4e5f6a7b809"
down_revision: Union[str, None] = "h3d4e5f6a708"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    op.add_column(
        "users",
        sa.Column(
            "charity_cashback_percent",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )
    if bind.dialect.name == "postgresql":
        op.create_check_constraint(
            "ck_users_charity_cashback_percent_step10",
            "users",
            "charity_cashback_percent >= 0 AND charity_cashback_percent <= 100 AND charity_cashback_percent % 10 = 0",
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.drop_constraint("ck_users_charity_cashback_percent_step10", "users", type_="check")
    op.drop_column("users", "charity_cashback_percent")
