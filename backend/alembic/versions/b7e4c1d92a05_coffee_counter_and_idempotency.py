from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'b7e4c1d92a05'
down_revision: Union[str, None] = '45686ff22496'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'users',
        sa.Column('coffee_smiles_count', sa.Integer(), nullable=False, server_default='0'),
    )
    op.create_table(
        'idempotency_records',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('key', sa.String(length=80), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('response_json', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('key'),
    )
    op.create_index(
        op.f('ix_idempotency_records_user_id'), 'idempotency_records', ['user_id'], unique=False
    )

    conn = op.get_bind()
    rows = conn.execute(
        sa.text(
            "SELECT user_id, merchant_category, merchant_name "
            "FROM transactions WHERE method = 'smile'"
        )
    ).fetchall()
    counters: dict[int, int] = {}
    for user_id, category, merchant_name in rows:
        if category == "coffee" or "кофе" in (merchant_name or "").lower():
            counters[user_id] = counters.get(user_id, 0) + 1
    for user_id, count in counters.items():
        conn.execute(
            sa.text("UPDATE users SET coffee_smiles_count = :count WHERE id = :user_id"),
            {"count": count, "user_id": user_id},
        )


def downgrade() -> None:
    op.drop_index(op.f('ix_idempotency_records_user_id'), table_name='idempotency_records')
    op.drop_table('idempotency_records')
    op.drop_column('users', 'coffee_smiles_count')
