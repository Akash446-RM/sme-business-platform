import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  PackagePlus,
  PackageX,
  RefreshCw,
  TrendingDown,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { inventoryApi, productApi } from '../api/endpoints';
import { DataTable, Pagination, SearchInput } from '../components/ui/DataTable';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Loading,
  Modal,
  PageHeader,
  Select,
  Spinner,
} from '../components/ui';
import { KpiCard } from '../components/ui/KpiCard';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../context/AuthContext';
import { useApi, useDebounced, usePaginatedList } from '../hooks/useApi';
import { MOVEMENT_STYLES, STOCK_STATUS_STYLES, URGENCY_STYLES } from '../utils/constants';
import { formatCurrency, formatDate, formatNumber, humanise, roleLabel } from '../utils/format';

const TABS = [
  { id: 'stock', label: 'Stock levels' },
  { id: 'recommendations', label: 'Reorder recommendations', managerOnly: true },
  { id: 'movement', label: 'Movement analysis' },
  { id: 'ledger', label: 'Transaction ledger', managerOnly: true },
];

export default function Inventory() {
  const { isManager } = useAuth();
  const toast = useToast();
  const visibleTabs = TABS.filter((item) => !item.managerOnly || isManager);

  const [tab, setTab] = useState('stock');
  const [refreshKey, setRefreshKey] = useState(0);
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustment, setAdjustment] = useState({ quantity: '', reason: '' });
  const [adjustingBusy, setAdjustingBusy] = useState(false);

  const { data: overview, loading, error, reload } = useApi(
    () => inventoryApi.overview(),
    [refreshKey],
  );

  const activeTab = visibleTabs.some((t) => t.id === tab) ? tab : 'stock';

  const openAdjust = (item, presetQuantity = '', presetReason = '') => {
    setAdjustTarget({
      product_id: item.product_id,
      name: item.name,
      sku: item.sku,
      stock: item.stock ?? item.current_stock ?? 0,
    });
    setAdjustment({
      quantity: presetQuantity ? String(presetQuantity) : '',
      reason: presetReason,
    });
  };

  const submitAdjustment = async (event) => {
    event.preventDefault();
    if (!adjustTarget) return;
    const qty = Number(adjustment.quantity);
    if (!qty || Number.isNaN(qty)) {
      toast.error('Enter a non-zero quantity change.');
      return;
    }
    setAdjustingBusy(true);
    try {
      await productApi.adjustStock(adjustTarget.product_id, {
        quantity: qty,
        reason: adjustment.reason.trim(),
      });
      toast.success(`Stock updated for ${adjustTarget.name}.`);
      setAdjustTarget(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setAdjustingBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Inventory"
        description={
          isManager
            ? 'Stock health, adjustments, demand-aware reorder advice and the full movement ledger.'
            : 'Check current stock availability and product movement.'
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <KpiCard key={index} loading />
          ))}
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {isManager ? (
            <KpiCard
              label="Stock value"
              value={formatCurrency(overview.total_stock_value, { compact: true })}
              hint={`${formatNumber(overview.total_units)} units on hand`}
              icon={Boxes}
            />
          ) : (
            <KpiCard
              label="Healthy stock"
              value={formatNumber(overview.healthy_count)}
              hint={`${formatNumber(overview.total_units)} units on hand`}
              icon={CheckCircle2}
            />
          )}
          <KpiCard
            label="Low stock"
            value={formatNumber(overview.low_stock_count)}
            hint="at or below reorder level"
            icon={AlertTriangle}
            tone="warning"
          />
          <KpiCard
            label="Out of stock"
            value={formatNumber(overview.out_of_stock_count)}
            hint="unavailable to sell"
            icon={PackageX}
            tone="danger"
          />
          <KpiCard
            label="Dead stock"
            value={formatNumber(overview.dead_stock_count)}
            hint="no sales in 90 days"
            icon={TrendingDown}
            tone="warning"
          />
        </div>
      )}

      <div className="mt-6 flex gap-1 overflow-x-auto border-b border-surface-border">
        {visibleTabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === item.id
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {activeTab === 'stock' && (
          <StockTab isManager={isManager} refreshKey={refreshKey} onAdjust={openAdjust} />
        )}
        {activeTab === 'recommendations' && isManager && (
          <RecommendationsTab refreshKey={refreshKey} onRestock={openAdjust} />
        )}
        {activeTab === 'movement' && <MovementTab isManager={isManager} refreshKey={refreshKey} />}
        {activeTab === 'ledger' && isManager && <LedgerTab refreshKey={refreshKey} />}
      </div>

      <Modal
        open={Boolean(adjustTarget)}
        title={`Adjust stock — ${adjustTarget?.name ?? ''}`}
        onClose={() => setAdjustTarget(null)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setAdjustTarget(null)}>
              Cancel
            </button>
            <button
              type="submit"
              form="inventory-adjust-form"
              className="btn-primary"
              disabled={adjustingBusy}
            >
              {adjustingBusy && <Spinner className="h-4 w-4 text-white" />}
              Apply adjustment
            </button>
          </>
        }
      >
        <form id="inventory-adjust-form" onSubmit={submitAdjustment} className="space-y-4">
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
            <span className="font-mono text-xs text-slate-500">{adjustTarget?.sku}</span> · Current
            stock: <strong className="text-slate-900">{adjustTarget?.stock}</strong> units
          </div>
          <Field
            label="Quantity change"
            required
            hint="Use a positive number for received stock, negative for a write-off or damage"
          >
            <input
              type="number"
              className="input"
              value={adjustment.quantity}
              onChange={(e) => setAdjustment({ ...adjustment, quantity: e.target.value })}
              placeholder="e.g. 25 or -3"
              required
            />
          </Field>
          <Field label="Reason" required>
            <input
              className="input"
              value={adjustment.reason}
              onChange={(e) => setAdjustment({ ...adjustment, reason: e.target.value })}
              placeholder="Supplier delivery received"
              minLength={3}
              required
            />
          </Field>
        </form>
      </Modal>
    </>
  );
}

/* -------------------------------------------------------------- stock tab */

function StockTab({ isManager, refreshKey, onAdjust }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const debouncedSearch = useDebounced(search);

  const filters = useMemo(
    () => ({ search: debouncedSearch || undefined, status: status || undefined, _r: refreshKey }),
    [debouncedSearch, status, refreshKey],
  );
  const fetchStock = useMemo(
    () => ({ _r, ...params }) => inventoryApi.stock(params),
    [],
  );
  const list = usePaginatedList(fetchStock, filters, 15);

  const columns = [
    {
      key: 'name',
      header: 'Product',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.name}</p>
          <p className="font-mono text-xs text-slate-500">{row.sku}</p>
        </div>
      ),
    },
    { key: 'category', header: 'Category' },
    { key: 'stock', header: 'Stock', align: 'right', render: (row) => formatNumber(row.stock) },
    { key: 'reorder_level', header: 'Reorder at', align: 'right' },
    {
      key: 'units_sold_30d',
      header: 'Sold (30d)',
      align: 'right',
      render: (row) => (
        <div>
          <p>{formatNumber(row.units_sold_30d)}</p>
          <p className="text-xs text-slate-500">{row.daily_velocity}/day</p>
        </div>
      ),
    },
    {
      key: 'days_of_cover',
      header: 'Cover',
      align: 'right',
      render: (row) =>
        row.days_of_cover !== null ? `${row.days_of_cover.toFixed(0)} days` : '—',
    },
    {
      key: 'movement_class',
      header: 'Movement',
      render: (row) => (
        <Badge className={MOVEMENT_STYLES[row.movement_class]}>
          {humanise(row.movement_class)}
        </Badge>
      ),
    },
    {
      key: 'stock_status',
      header: 'Status',
      render: (row) => (
        <Badge className={STOCK_STATUS_STYLES[row.stock_status]}>
          {humanise(row.stock_status)}
        </Badge>
      ),
    },
    ...(isManager
      ? [
          {
            key: 'actions',
            header: '',
            align: 'right',
            render: (row) => (
              <button
                type="button"
                className="btn-ghost inline-flex items-center gap-1 px-2 py-1 text-xs text-brand-700 hover:bg-brand-50"
                onClick={() => onAdjust(row)}
                title="Adjust stock"
              >
                <PackagePlus className="h-3.5 w-3.5" />
                Adjust
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <Card bodyClassName="p-0">
      <div className="flex flex-col gap-3 border-b border-surface-border p-4 sm:flex-row">
        <SearchInput value={search} onChange={setSearch} placeholder="Search products…" className="sm:max-w-sm" />
        <Select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          placeholder="All stock states"
          options={[
            { value: 'healthy', label: 'Healthy' },
            { value: 'low', label: 'Low stock' },
            { value: 'out_of_stock', label: 'Out of stock' },
            { value: 'overstock', label: 'Overstock' },
          ]}
        />
      </div>
      <DataTable
        columns={columns}
        rows={list.items}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        emptyTitle="No products match"
      />
      <Pagination
        page={list.page}
        totalPages={list.totalPages}
        total={list.total}
        pageSize={15}
        onChange={list.setPage}
      />
    </Card>
  );
}

/* --------------------------------------------------- recommendations tab */

function RecommendationsTab({ refreshKey, onRestock }) {
  const [horizon, setHorizon] = useState(7);
  const [selected, setSelected] = useState(null);
  const { data, loading, error, reload } = useApi(
    () => inventoryApi.recommendations({ horizon_days: horizon, limit: 50 }),
    [horizon, refreshKey],
  );

  const totalCost = (data ?? []).reduce((sum, item) => sum + Number(item.estimated_cost), 0);

  return (
    <>
      <Card
        title={`Reorder recommendations (${horizon}-day horizon)`}
        action={
          <div className="flex items-center gap-2">
            <Select
              value={String(horizon)}
              onChange={(event) => setHorizon(Number(event.target.value))}
              options={[
                { value: '7', label: '7 days' },
                { value: '14', label: '14 days' },
                { value: '30', label: '30 days' },
              ]}
            />
            <button type="button" className="btn-secondary" onClick={reload}>
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        }
        bodyClassName="p-0"
      >
        {loading ? (
          <Loading label="Calculating demand-aware recommendations…" />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !data?.length ? (
          <EmptyState
            title="Nothing needs reordering"
            message={`Every product has enough stock to cover forecast demand for the next ${horizon} days.`}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-border bg-slate-50 px-5 py-3 text-sm">
              <span className="text-slate-600">
                <strong className="text-slate-900">{data.length}</strong> products to reorder
              </span>
              <span className="text-slate-600">
                Estimated cost <strong className="text-slate-900">{formatCurrency(totalCost)}</strong>
              </span>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="text-right">Stock</th>
                    <th className="text-right">Forecast demand</th>
                    <th className="text-right">Safety stock</th>
                    <th className="text-right">Order qty</th>
                    <th className="text-right">Est. cost</th>
                    <th>Urgency</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.map((item) => (
                    <tr key={item.product_id}>
                      <td>
                        <p className="font-medium text-slate-900">{item.name}</p>
                        <p className="font-mono text-xs text-slate-500">{item.sku}</p>
                      </td>
                      <td className="text-right">{item.current_stock}</td>
                      <td className="text-right">
                        <p>{item.forecast_demand.toFixed(0)}</p>
                        <p className="text-xs text-slate-500">
                          {item.forecast_source === 'ml_demand_model' ? 'ML model' : 'velocity'}
                        </p>
                      </td>
                      <td className="text-right">{item.safety_stock.toFixed(0)}</td>
                      <td className="text-right text-base font-semibold text-slate-900">
                        {item.recommended_quantity}
                      </td>
                      <td className="text-right">{formatCurrency(item.estimated_cost)}</td>
                      <td>
                        <Badge className={URGENCY_STYLES[item.urgency]}>
                          {humanise(item.urgency)}
                        </Badge>
                      </td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            className="btn-ghost px-2 py-1 text-xs"
                            onClick={() => setSelected(item)}
                          >
                            Why?
                          </button>
                          <button
                            type="button"
                            className="btn-ghost inline-flex items-center gap-1 px-2 py-1 text-xs text-brand-700 hover:bg-brand-50"
                            onClick={() =>
                              onRestock(
                                item,
                                item.recommended_quantity,
                                `Restock based on ${horizon}-day reorder recommendation`,
                              )
                            }
                          >
                            <PackagePlus className="h-3.5 w-3.5" />
                            Restock
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      <Modal
        open={Boolean(selected)}
        title={selected ? `Why reorder ${selected.name}?` : ''}
        onClose={() => setSelected(null)}
        width="max-w-xl"
      >
        {selected && (
          <div className="space-y-4">
            <div className="rounded-lg bg-brand-50 px-4 py-3">
              <p className="text-sm text-brand-900">
                Recommended order:{' '}
                <strong className="text-base">{selected.recommended_quantity} units</strong> —
                estimated cost {formatCurrency(selected.estimated_cost)}
              </p>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Reasoning
              </p>
              <ul className="space-y-1.5">
                {selected.reasons.map((reason, index) => (
                  <li key={index} className="flex gap-2 text-sm text-slate-700">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand-500" />
                    {reason}
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Evidence
              </p>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                {Object.entries(selected.evidence)
                  .filter(([key]) => key !== 'formula')
                  .map(([key, value]) => (
                    <div key={key} className="rounded bg-slate-50 px-3 py-2">
                      <dt className="text-xs text-slate-500">{humanise(key)}</dt>
                      <dd className="font-medium text-slate-900">{String(value ?? '—')}</dd>
                    </div>
                  ))}
              </dl>
              <p className="mt-2 rounded bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100">
                {selected.evidence.formula}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

/* ----------------------------------------------------------- movement tab */

function MovementTab({ isManager, refreshKey }) {
  const { data, loading, error, reload } = useApi(
    () => inventoryApi.movement({ window_days: 30, limit: 10 }),
    [refreshKey],
  );
  const { data: valuation } = useApi(() => inventoryApi.valuation(), [refreshKey], {
    skip: !isManager,
  });

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <MovementList
        title="Fast moving (last 30 days)"
        items={data.fast_moving}
        showRevenue={isManager}
      />
      <MovementList
        title="Slow moving (last 30 days)"
        items={data.slow_moving}
        showRevenue={isManager}
      />
      <MovementList title="Never sold" items={data.never_sold} />
      {isManager && (
        <Card title="Stock value by category" bodyClassName="p-0">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th className="text-right">Products</th>
                  <th className="text-right">Units</th>
                  <th className="text-right">Cost value</th>
                  <th className="text-right">Potential margin</th>
                </tr>
              </thead>
              <tbody>
                {(valuation ?? []).map((row) => (
                  <tr key={row.category}>
                    <td className="font-medium text-slate-900">{row.category}</td>
                    <td className="text-right">{row.product_count}</td>
                    <td className="text-right">{formatNumber(row.total_units)}</td>
                    <td className="text-right">{formatCurrency(row.cost_value)}</td>
                    <td className="text-right text-emerald-700">
                      {formatCurrency(row.potential_margin)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function MovementList({ title, items, showRevenue }) {
  return (
    <Card title={title} bodyClassName="p-0">
      {!items?.length ? (
        <EmptyState title="No products in this group" className="py-8" />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Product</th>
                <th className="text-right">Stock</th>
                <th className="text-right">Units sold</th>
                {showRevenue && <th className="text-right">Revenue</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.product_id}>
                  <td>
                    <p className="font-medium text-slate-900">{item.name}</p>
                    <p className="text-xs text-slate-500">{item.category}</p>
                  </td>
                  <td className="text-right">{formatNumber(item.stock)}</td>
                  <td className="text-right">{formatNumber(item.units_sold)}</td>
                  {showRevenue && (
                    <td className="text-right">{formatCurrency(item.revenue)}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------- ledger tab */

function LedgerTab({ refreshKey }) {
  const [type, setType] = useState('');
  const filters = useMemo(
    () => ({ transaction_type: type || undefined, _r: refreshKey }),
    [type, refreshKey],
  );
  const fetchTransactions = useMemo(
    () => ({ _r, ...params }) => inventoryApi.transactions(params),
    [],
  );
  const list = usePaginatedList(fetchTransactions, filters, 20);

  const columns = [
    {
      key: 'created_at',
      header: 'When',
      render: (row) => (
        <span className="whitespace-nowrap text-xs">
          {formatDate(row.created_at, { withTime: true })}
        </span>
      ),
    },
    {
      key: 'product_name',
      header: 'Product',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.product_name ?? `#${row.product_id}`}</p>
          <p className="font-mono text-xs text-slate-500">{row.product_sku}</p>
        </div>
      ),
    },
    {
      key: 'transaction_type',
      header: 'Type',
      render: (row) => (
        <div>
          <Badge className="bg-slate-100 text-slate-600">{humanise(row.transaction_type)}</Badge>
          {row.notes && (
            <p className="mt-0.5 max-w-[200px] truncate text-xs text-slate-500" title={row.notes}>
              {row.notes}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'quantity',
      header: 'Change',
      align: 'right',
      render: (row) => (
        <span className={row.quantity < 0 ? 'font-medium text-red-600' : 'font-medium text-emerald-700'}>
          {row.quantity > 0 ? '+' : ''}
          {row.quantity}
        </span>
      ),
    },
    {
      key: 'stock',
      header: 'Stock after',
      align: 'right',
      render: (row) => (
        <span className="text-slate-600">
          {row.previous_stock} → <strong className="text-slate-900">{row.new_stock}</strong>
        </span>
      ),
    },
    {
      key: 'created_by',
      header: 'By',
      render: (row) =>
        row.created_by_name ? (
          <div>
            <p className="text-xs font-medium text-slate-900">{row.created_by_name}</p>
            <p className="text-[11px] text-slate-500">{roleLabel(row.created_by_role)}</p>
          </div>
        ) : (
          <span className="text-xs text-slate-400">System</span>
        ),
    },
    {
      key: 'reference',
      header: 'Reference',
      render: (row) => <span className="font-mono text-xs">{row.reference ?? '—'}</span>,
    },
  ];

  return (
    <Card bodyClassName="p-0">
      <div className="border-b border-surface-border p-4">
        <Select
          value={type}
          onChange={(event) => setType(event.target.value)}
          placeholder="All movement types"
          options={[
            { value: 'sale', label: 'Sale' },
            { value: 'purchase', label: 'Purchase' },
            { value: 'adjustment', label: 'Adjustment' },
            { value: 'return', label: 'Return' },
            { value: 'damage', label: 'Damage' },
            { value: 'initial', label: 'Opening stock' },
          ]}
          className="sm:max-w-xs"
        />
      </div>
      <DataTable
        columns={columns}
        rows={list.items}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        emptyTitle="No stock movements recorded"
      />
      <Pagination
        page={list.page}
        totalPages={list.totalPages}
        total={list.total}
        pageSize={20}
        onChange={list.setPage}
      />
    </Card>
  );
}
