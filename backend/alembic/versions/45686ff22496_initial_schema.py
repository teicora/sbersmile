from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '45686ff22496'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

def upgrade() -> None:
    op.create_table('achievements',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('code', sa.String(length=64), nullable=False),
    sa.Column('title', sa.String(length=120), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('icon_name', sa.String(length=48), nullable=False),
    sa.Column('category', sa.String(length=32), nullable=False),
    sa.Column('target_value', sa.Integer(), nullable=False),
    sa.Column('luchiki_reward', sa.Integer(), nullable=False),
    sa.Column('sort_order', sa.Integer(), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('code')
    )
    op.create_table('charity_funds',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('slug', sa.String(length=64), nullable=False),
    sa.Column('name', sa.String(length=160), nullable=False),
    sa.Column('category', sa.String(length=64), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('icon_emoji', sa.String(length=16), nullable=False),
    sa.Column('accent_color', sa.String(length=16), nullable=False),
    sa.Column('total_collected_rub', sa.Numeric(precision=14, scale=2), nullable=False),
    sa.Column('goal_rub', sa.Numeric(precision=14, scale=2), nullable=False),
    sa.Column('supporters_count', sa.Integer(), nullable=False),
    sa.Column('is_active', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('slug')
    )
    op.create_table('city_stats',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('code', sa.String(length=32), nullable=False),
    sa.Column('name', sa.String(length=80), nullable=False),
    sa.Column('region_badge', sa.String(length=64), nullable=False),
    sa.Column('total_smiles', sa.Integer(), nullable=False),
    sa.Column('smiles_per_1000', sa.Numeric(precision=8, scale=2), nullable=False),
    sa.Column('total_charity_rub', sa.Numeric(precision=14, scale=2), nullable=False),
    sa.Column('active_users_count', sa.Integer(), nullable=False),
    sa.Column('goal_title', sa.String(length=160), nullable=False),
    sa.Column('goal_progress_pct', sa.Numeric(precision=5, scale=2), nullable=False),
    sa.Column('goal_smiles', sa.Integer(), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_city_stats_code'), 'city_stats', ['code'], unique=True)
    op.create_table('rewards',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('code', sa.String(length=64), nullable=False),
    sa.Column('title', sa.String(length=140), nullable=False),
    sa.Column('subtitle', sa.String(length=220), nullable=False),
    sa.Column('partner_name', sa.String(length=64), nullable=False),
    sa.Column('reward_type', sa.String(length=32), nullable=False),
    sa.Column('cost_luchiki', sa.Integer(), nullable=False),
    sa.Column('charity_amount_rub', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('badge_text', sa.String(length=32), nullable=True),
    sa.Column('icon_name', sa.String(length=48), nullable=False),
    sa.Column('is_active', sa.Boolean(), nullable=False),
    sa.Column('sort_order', sa.Integer(), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('code')
    )
    op.create_table('terminals',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('name', sa.String(length=160), nullable=False),
    sa.Column('category', sa.String(length=32), nullable=False),
    sa.Column('address', sa.String(length=220), nullable=False),
    sa.Column('city_code', sa.String(length=32), nullable=False),
    sa.Column('lat', sa.Float(), nullable=False),
    sa.Column('lng', sa.Float(), nullable=False),
    sa.Column('bonus_luchiki', sa.Integer(), nullable=False),
    sa.Column('promo_text', sa.String(length=220), nullable=False),
    sa.Column('is_active', sa.Boolean(), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_terminals_category'), 'terminals', ['category'], unique=False)
    op.create_index(op.f('ix_terminals_city_code'), 'terminals', ['city_code'], unique=False)
    op.create_table('stories',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('fund_id', sa.Integer(), nullable=True),
    sa.Column('city_code', sa.String(length=32), nullable=True),
    sa.Column('title', sa.String(length=140), nullable=False),
    sa.Column('subtitle', sa.String(length=220), nullable=False),
    sa.Column('badge_text', sa.String(length=48), nullable=False),
    sa.Column('body_text', sa.Text(), nullable=False),
    sa.Column('impact_metric', sa.String(length=80), nullable=False),
    sa.Column('total_raised_rub', sa.Numeric(precision=14, scale=2), nullable=False),
    sa.Column('total_smiles', sa.Integer(), nullable=False),
    sa.Column('base_personal_rub', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('gradient_theme', sa.String(length=32), nullable=False),
    sa.Column('cover_emoji', sa.String(length=16), nullable=False),
    sa.Column('is_closed_campaign', sa.Boolean(), nullable=False),
    sa.Column('sort_order', sa.Integer(), nullable=False),
    sa.Column('published_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['city_code'], ['city_stats.code'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['fund_id'], ['charity_funds.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_table('users',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('phone', sa.String(length=20), nullable=False),
    sa.Column('full_name', sa.String(length=120), nullable=False),
    sa.Column('avatar_initials', sa.String(length=4), nullable=False),
    sa.Column('city_code', sa.String(length=32), nullable=False),
    sa.Column('has_biometry', sa.Boolean(), nullable=False),
    sa.Column('biometrics_status', sa.String(length=32), nullable=False),
    sa.Column('onboarding_branch', sa.String(length=32), nullable=True),
    sa.Column('onboarding_completed', sa.Boolean(), nullable=False),
    sa.Column('step_gosuslugi_biometry', sa.Boolean(), nullable=False),
    sa.Column('step_sbol_linked', sa.Boolean(), nullable=False),
    sa.Column('step_first_payment', sa.Boolean(), nullable=False),
    sa.Column('streak_count', sa.Integer(), nullable=False),
    sa.Column('max_streak', sa.Integer(), nullable=False),
    sa.Column('streak_freezes', sa.Integer(), nullable=False),
    sa.Column('streak_at_risk', sa.Boolean(), nullable=False),
    sa.Column('luchiki_balance', sa.Integer(), nullable=False),
    sa.Column('total_luchiki_earned', sa.Integer(), nullable=False),
    sa.Column('xp', sa.Integer(), nullable=False),
    sa.Column('level', sa.Integer(), nullable=False),
    sa.Column('raffle_tickets', sa.Integer(), nullable=False),
    sa.Column('total_smiles_count', sa.Integer(), nullable=False),
    sa.Column('total_transactions_count', sa.Integer(), nullable=False),
    sa.Column('charity_rounding_enabled', sa.Boolean(), nullable=False),
    sa.Column('charity_monthly_spent', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('charity_monthly_limit', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('charity_monthly_period', sa.String(length=7), nullable=False),
    sa.Column('total_charity_contributed', sa.Numeric(precision=12, scale=2), nullable=False),
    sa.Column('selected_fund_id', sa.Integer(), nullable=True),
    sa.Column('pinless_limit_rub', sa.Integer(), nullable=False),
    sa.Column('a11y_large_font', sa.Boolean(), nullable=False),
    sa.Column('shield_notifications_enabled', sa.Boolean(), nullable=False),
    sa.Column('shield_anti_spoofing_enabled', sa.Boolean(), nullable=False),
    sa.Column('last_smile_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['city_code'], ['city_stats.code'], ),
    sa.ForeignKeyConstraint(['selected_fund_id'], ['charity_funds.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_users_city_code'), 'users', ['city_code'], unique=False)
    op.create_index(op.f('ix_users_phone'), 'users', ['phone'], unique=True)
    op.create_table('transactions',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('terminal_id', sa.Integer(), nullable=True),
    sa.Column('fund_id', sa.Integer(), nullable=True),
    sa.Column('merchant_name', sa.String(length=160), nullable=False),
    sa.Column('merchant_category', sa.String(length=64), nullable=False),
    sa.Column('city_code', sa.String(length=32), nullable=False),
    sa.Column('amount', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('method', sa.String(length=16), nullable=False),
    sa.Column('has_smile_terminal', sa.Boolean(), nullable=False),
    sa.Column('luchiki_earned', sa.Integer(), nullable=False),
    sa.Column('bonus_luchiki', sa.Integer(), nullable=False),
    sa.Column('missed_luchiki', sa.Integer(), nullable=False),
    sa.Column('streak_before', sa.Integer(), nullable=False),
    sa.Column('streak_after', sa.Integer(), nullable=False),
    sa.Column('multiplier_applied', sa.Numeric(precision=3, scale=1), nullable=False),
    sa.Column('charity_rounding_rub', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('missed_charity_rub', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('streak_status', sa.String(length=24), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['fund_id'], ['charity_funds.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['terminal_id'], ['terminals.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_transactions_city_code'), 'transactions', ['city_code'], unique=False)
    op.create_index(op.f('ix_transactions_created_at'), 'transactions', ['created_at'], unique=False)
    op.create_index(op.f('ix_transactions_user_id'), 'transactions', ['user_id'], unique=False)
    op.create_table('user_achievements',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('achievement_id', sa.Integer(), nullable=False),
    sa.Column('progress_value', sa.Integer(), nullable=False),
    sa.Column('unlocked', sa.Boolean(), nullable=False),
    sa.Column('unlocked_at', sa.DateTime(timezone=True), nullable=True),
    sa.ForeignKeyConstraint(['achievement_id'], ['achievements.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('user_id', 'achievement_id', name='uq_user_achievement')
    )
    op.create_index(op.f('ix_user_achievements_user_id'), 'user_achievements', ['user_id'], unique=False)
    op.create_table('user_rewards',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('reward_id', sa.Integer(), nullable=True),
    sa.Column('title', sa.String(length=140), nullable=False),
    sa.Column('reward_type', sa.String(length=32), nullable=False),
    sa.Column('cost_luchiki', sa.Integer(), nullable=False),
    sa.Column('promo_code', sa.String(length=64), nullable=True),
    sa.Column('status', sa.String(length=24), nullable=False),
    sa.Column('metadata_json', sa.JSON(), nullable=False),
    sa.Column('redeemed_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['reward_id'], ['rewards.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_user_rewards_redeemed_at'), 'user_rewards', ['redeemed_at'], unique=False)
    op.create_index(op.f('ix_user_rewards_user_id'), 'user_rewards', ['user_id'], unique=False)

def downgrade() -> None:
    op.drop_index(op.f('ix_user_rewards_user_id'), table_name='user_rewards')
    op.drop_index(op.f('ix_user_rewards_redeemed_at'), table_name='user_rewards')
    op.drop_table('user_rewards')
    op.drop_index(op.f('ix_user_achievements_user_id'), table_name='user_achievements')
    op.drop_table('user_achievements')
    op.drop_index(op.f('ix_transactions_user_id'), table_name='transactions')
    op.drop_index(op.f('ix_transactions_created_at'), table_name='transactions')
    op.drop_index(op.f('ix_transactions_city_code'), table_name='transactions')
    op.drop_table('transactions')
    op.drop_index(op.f('ix_users_phone'), table_name='users')
    op.drop_index(op.f('ix_users_city_code'), table_name='users')
    op.drop_table('users')
    op.drop_table('stories')
    op.drop_index(op.f('ix_terminals_city_code'), table_name='terminals')
    op.drop_index(op.f('ix_terminals_category'), table_name='terminals')
    op.drop_table('terminals')
    op.drop_table('rewards')
    op.drop_index(op.f('ix_city_stats_code'), table_name='city_stats')
    op.drop_table('city_stats')
    op.drop_table('charity_funds')
    op.drop_table('achievements')
