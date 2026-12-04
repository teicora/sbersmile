from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "g2c3d4e5f607"
down_revision: Union[str, None] = "f1b2c3d4e506"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "onboarding_bonus_awarded",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.add_column(
        "users",
        sa.Column("keycloak_sub", sa.String(length=64), nullable=True),
    )
    op.create_index("ix_users_keycloak_sub", "users", ["keycloak_sub"], unique=True)
    op.add_column(
        "users",
        sa.Column(
            "streak_reminder_sunday",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
    )
    op.add_column(
        "users",
        sa.Column(
            "selected_card_mask",
            sa.String(length=64),
            nullable=False,
            server_default="СберКарта МИР •• 4812",
        ),
    )

    op.execute(
        sa.text(
            "UPDATE users SET onboarding_bonus_awarded = true "
            "WHERE onboarding_completed = true "
            "OR EXISTS ("
            "SELECT 1 FROM luchiki_ledger "
            "WHERE luchiki_ledger.user_id = users.id AND luchiki_ledger.reason = 'onboarding'"
            ")"
        )
    )

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute(
            sa.text(
                "UPDATE users SET last_smile_date = (last_smile_at AT TIME ZONE 'Europe/Moscow')::date "
                "WHERE last_smile_date IS NULL AND last_smile_at IS NOT NULL"
            )
        )
        op.execute(
            sa.text(
                "DELETE FROM luchiki_ledger a USING luchiki_ledger b "
                "WHERE a.id > b.id AND a.user_id = b.user_id "
                "AND a.reason = 'onboarding' AND b.reason = 'onboarding'"
            )
        )

    op.create_index(
        "uq_luchiki_ledger_onboarding_user",
        "luchiki_ledger",
        ["user_id"],
        unique=True,
        sqlite_where=sa.text("reason = 'onboarding'"),
        postgresql_where=sa.text("reason = 'onboarding'"),
    )

    op.create_table(
        "processed_outbox_events",
        sa.Column("outbox_key", sa.String(length=80), nullable=False),
        sa.Column(
            "processed_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()") if bind.dialect.name == "postgresql" else sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("outbox_key"),
    )

    if bind.dialect.name == "postgresql":
        op.execute(
            sa.text(
                "ALTER TABLE idempotency_records DROP CONSTRAINT IF EXISTS idempotency_records_key_key"
            )
        )
        op.create_index("ix_idempotency_records_key", "idempotency_records", ["key"], unique=False)
        op.create_unique_constraint(
            "uq_idempotency_user_key", "idempotency_records", ["user_id", "key"]
        )

        op.alter_column("raffle_draws", "winner_user_id", existing_type=sa.Integer(), nullable=True)
        op.alter_column("raffle_draws", "prize_promo", existing_type=sa.String(length=64), nullable=True)
        op.execute(
            sa.text(
                "UPDATE raffle_draws SET winner_user_id = NULL "
                "WHERE winner_user_id IS NOT NULL "
                "AND NOT EXISTS (SELECT 1 FROM users WHERE users.id = raffle_draws.winner_user_id)"
            )
        )
        op.create_foreign_key(
            "fk_raffle_draws_winner_user_id",
            "raffle_draws",
            "users",
            ["winner_user_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.drop_constraint("fk_raffle_draws_winner_user_id", "raffle_draws", type_="foreignkey")
        op.alter_column("raffle_draws", "prize_promo", existing_type=sa.String(length=64), nullable=False)
        op.alter_column("raffle_draws", "winner_user_id", existing_type=sa.Integer(), nullable=False)
        op.drop_constraint("uq_idempotency_user_key", "idempotency_records", type_="unique")
        op.drop_index("ix_idempotency_records_key", table_name="idempotency_records")
        op.create_unique_constraint("idempotency_records_key_key", "idempotency_records", ["key"])

    op.drop_table("processed_outbox_events")
    op.drop_index("uq_luchiki_ledger_onboarding_user", table_name="luchiki_ledger")
    op.drop_column("users", "selected_card_mask")
    op.drop_column("users", "streak_reminder_sunday")
    op.drop_index("ix_users_keycloak_sub", table_name="users")
    op.drop_column("users", "keycloak_sub")
    op.drop_column("users", "onboarding_bonus_awarded")
