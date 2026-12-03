from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'd9e2f3a8c114'
down_revision: Union[str, None] = 'c3f8a1e07b42'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES_WITH_TIMESTAMPS = {
    "users": ["last_smile_at", "created_at", "updated_at"],
    "transactions": ["created_at"],
    "charity_funds": ["created_at"],
    "city_stats": ["updated_at"],
    "stories": ["published_at"],
    "terminals": [],
    "rewards": [],
    "user_rewards": ["redeemed_at"],
    "user_achievements": ["unlocked_at"],
    "achievements": [],
    "idempotency_records": ["created_at"],
    "event_outbox": ["created_at", "published_at"],
    "luchiki_ledger": ["created_at"],
}


def upgrade() -> None:
    op.create_index(
        'uq_luchiki_ledger_reason_ref', 'luchiki_ledger', ['reason', 'ref_id'], unique=True
    )
    op.add_column(
        'event_outbox',
        sa.Column('published_kafka_at', sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        'ix_event_outbox_unpublished_kafka', 'event_outbox', ['id'],
        unique=False,
        sqlite_where=sa.text('published_kafka_at IS NULL'),
        postgresql_where=sa.text('published_kafka_at IS NULL'),
    )
    op.add_column(
        'users',
        sa.Column('last_smile_date', sa.Date(), nullable=True),
    )
    op.create_table(
        'raffle_draws',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('week_start', sa.Date(), nullable=False),
        sa.Column('winner_user_id', sa.Integer(), nullable=False),
        sa.Column('tickets_in_pool', sa.Integer(), nullable=False),
        sa.Column('prize_promo', sa.String(length=64), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('week_start'),
    )

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table, columns in TABLES_WITH_TIMESTAMPS.items():
            for column in columns:
                bind.execute(
                    sa.text(
                        f"ALTER TABLE {table} ALTER COLUMN {column} "
                        f"SET DEFAULT now()"
                    )
                )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table, columns in TABLES_WITH_TIMESTAMPS.items():
            for column in columns:
                bind.execute(
                    sa.text(f"ALTER TABLE {table} ALTER COLUMN {column} DROP DEFAULT")
                )
    op.drop_table('raffle_draws')
    op.drop_column('users', 'last_smile_date')
    op.drop_index('ix_event_outbox_unpublished_kafka', table_name='event_outbox')
    op.drop_column('event_outbox', 'published_kafka_at')
    op.drop_index('uq_luchiki_ledger_reason_ref', table_name='luchiki_ledger')
