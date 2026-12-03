from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'c3f8a1e07b42'
down_revision: Union[str, None] = 'b7e4c1d92a05'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'event_outbox',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('topic', sa.String(length=64), nullable=False),
        sa.Column('aggregate_id', sa.Integer(), nullable=False),
        sa.Column('payload_json', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('published_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        'ix_event_outbox_unpublished', 'event_outbox', ['id'],
        unique=False,
        sqlite_where=sa.text('published_at IS NULL'),
        postgresql_where=sa.text('published_at IS NULL'),
    )
    op.create_table(
        'luchiki_ledger',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('delta', sa.Integer(), nullable=False),
        sa.Column('reason', sa.String(length=40), nullable=False),
        sa.Column('ref_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_luchiki_ledger_user_id'), 'luchiki_ledger', ['user_id'], unique=False)
    op.create_index(
        'ix_transactions_user_created', 'transactions',
        ['user_id', 'created_at', 'id'], unique=False,
    )


def downgrade() -> None:
    op.drop_index('ix_transactions_user_created', table_name='transactions')
    op.drop_index(op.f('ix_luchiki_ledger_user_id'), table_name='luchiki_ledger')
    op.drop_table('luchiki_ledger')
    op.drop_index('ix_event_outbox_unpublished', table_name='event_outbox')
    op.drop_table('event_outbox')
