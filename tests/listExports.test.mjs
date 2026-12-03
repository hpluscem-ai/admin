import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'

const jsx = (type, props) => ({ type, props })
const tick = () => new Promise(resolve => setImmediate(resolve))
function find(node, type) {
  if (!node || typeof node !== 'object') return undefined
  if (node.type === type) return node
  return [node.props?.children].flat(Infinity).map(child => find(child, type)).find(Boolean)
}
const driver = id => ({ id, logisticsCompanyId: id, logisticsCompanyName: id, name: id, phone: '01012345678', email: `${id}@example.test`, joinedAt: '2020-01-01', totalAmount: 200000, mileage: 3000 })
const station = (id, pole) => ({ id, businessName: id, pole, roadAddress: '서울', note: null, latitude: 37.5, longitude: 127.1, createdAt: '2020-01-01', devices: [{ id: 'one', model: '모델', capacityLiters: 1000, active: true }] })
const receipt = id => ({ id, reviewVersion: 'a'.repeat(64), settlementId: null, userId: id, logisticsCompanyId: id, logisticsCompanyName: id, name: id, phone: '01012345678', receiptAmount: 200000, meterAmount: 200000, finalAmount: 200000, liters: '100', mileageAmount: 3000, receiptAt: '2020-01-01', matchStatus: 'matched', ocrErrorCode: null, status: 'approved', rejectionReason: null, photos: { receipt: `/api/v1/admin/mileage/applications/${id}/photos/receipt`, meter: `/api/v1/admin/mileage/applications/${id}/photos/meter` } })
const company = month => ({ id: month, month, businessName: month, businessNumber: '00123', corporateRegistrationNumber: '456', businessAddress: '서울', managerName: '담당자', managerPhone: '01012345678', bankCode: '4', accountNumber: '001234567890', accountHolder: '예금주', active: true, mileage: 3000, registeredMileage: 3000, additionalUnpaidMileage: 0, transferStatus: 'pending' })
const datasets = { drivers: [driver('visible'), driver('hidden')], stations: [station('visible', 'GS'), station('hidden', '농협')], 'mileage/applications': [receipt('visible'), receipt('hidden')], 'settlements/all': [company('2026-08'), company('2026-09')] }

function mount(page, overrides = {}) {
  const calls = [], downloads = [], slots = [], effects = [], window = { location: { pathname: '/test' } }
  let index = 0
  const react = {
    useRef(initial) { const key = index++; return slots[key] ??= { current: initial } },
    useState(initial) { const key = index++; if (!(key in slots)) slots[key] = typeof initial === 'function' ? initial() : initial; return [slots[key], value => { slots[key] = typeof value === 'function' ? value(slots[key]) : value }] },
    useEffect(effect, deps) { const key = index++, old = slots[key]; if (!old || deps.some((d, i) => d !== old.deps[i])) effects.push(() => { old?.cleanup?.(); slots[key] = { deps, cleanup: effect() } }) },
  }
  const imports = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    '../navigation': { navigate: path => { window.location.pathname = path } },
    './adminAuth': { isInvalidAdminSession: () => false, requestAdmin: async path => { calls.push(path); return overrides.request ? overrides.request(path) : datasets[path] ?? (path.startsWith('settlements?') ? [company('2026-10')] : datasets[path.split('?')[0]]?.slice(0, 1)) } },
    '../utils/tableExport': { downloadTableWorkbook: (...args) => downloads.push(args) },
  }
  imports['../adminAuth'] = imports['./adminAuth']
  for (const name of ['DataPageHeader', 'DataTable', 'ConfirmationDialog', 'FormControls', 'StatusSelect']) imports[`../components/${name}`] = { [name]: name, NoticeDialog: 'NoticeDialog', TextField: 'TextField' }
  imports['../components/PageFilters'] = { SearchFilter: 'SearchFilter', AffiliationFilter: 'AffiliationFilter', DateRangeFilter: 'DateRangeFilter' }
  function load(path) {
    const code = ts.transpileModule(readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText
    const exports = {}
    new Function('require', 'exports', 'window', code)(name => { if (name.endsWith('.svg')) return { default: name }; assert.ok(name in imports, name); return imports[name] }, exports, window)
    return exports
  }
  imports['./data/bankCodeOptions'] = load('data/bankCodeOptions.ts')
  imports['./utils/dateRange'] = imports['../utils/dateRange'] = load('utils/dateRange.ts')
  for (const api of ['drivers', 'stations', 'receipts', 'logisticsCompanies', 'settlements']) imports[`../${api}`] = load(`${api}.ts`)
  const Component = load(page === 'DataPageHeader' ? 'components/DataPageHeader.tsx' : `pages/${page}.tsx`)[page]
  const h = { calls, downloads, window, api: imports['../settlements'], render(props = {}) { index = 0; const tree = Component(props); effects.splice(0).forEach(effect => effect()); return tree }, unmount() { slots.forEach(slot => slot?.cleanup?.()) } }
  h.render()
  return h
}

for (const [page, endpoint] of [['DriverDataPage', 'drivers'], ['InfrastructureDataPage', 'stations'], ['ReceiptDataPage', 'mileage/applications']]) {
  test(`${page} exports every server row independently of current filters`, async () => {
    const h = mount(page)
    await tick()
    find(h.render(), 'SearchFilter').props.onChange('visible')
    const filter = find(h.render(), 'AffiliationFilter')
    filter.props.onChange(page === 'InfrastructureDataPage' ? 'GS' : 'visible')
    h.render(); await tick()
    const rows = await find(h.render(), 'DataPageHeader').props.onExport()
    assert.equal(h.calls.at(-1), endpoint)
    assert.equal(rows.length, 3)
    assert.ok(rows[2].includes('hidden'))
    assert.ok(rows.flat().every(value => typeof value === 'string'))
    h.unmount()
  })
}

test('Pole choices come from all stations and filter the displayed device rows only', async () => {
  const h = mount('InfrastructureDataPage')
  await tick()
  const pole = find(h.render(), 'AffiliationFilter').props
  assert.equal(pole.placeholder, 'Pole 전체')
  assert.deepEqual(pole.options, ['GS', '농협'])
  pole.onChange('농협')
  assert.deepEqual(find(h.render(), 'DataTable').props.rows, [])
  pole.onChange('GS')
  assert.equal(find(h.render(), 'DataTable').props.rows[0].pole, 'GS')
  h.unmount()
})

test('receipt export excludes photo columns and URLs while keeping amounts aligned', async () => {
  const h = mount('ReceiptDataPage')
  await tick()
  const rows = await find(h.render(), 'DataPageHeader').props.onExport()
  assert.deepEqual(rows[0], ['소속', '이름', '연락처', '영수증 금액', '계기판 금액', '일치여부', '최종 금액', '주유량(L)', '적립 마일리지', '영수일시', '승인여부'])
  for (const row of rows.slice(1)) {
    assert.equal(row.length, rows[0].length)
    assert.deepEqual(row.slice(3, 8), ['200,000', '200,000', '일치', '200,000', '100'])
  }
  assert.equal(rows.flat().some(value => value.includes('/photos/')), false)
  h.unmount()
})

test('receipt export uses the same names for all five match statuses as the screen', async () => {
  const cases = [
    ['pending', '불일치'], ['matched', '일치'], ['mismatched', '불일치'],
    ['ocr_failed', '불일치'], ['duplicate_suspected', '불일치'],
  ]
  const h = mount('ReceiptDataPage', {
    request: () => cases.map(([matchStatus]) => ({ ...receipt(matchStatus), matchStatus })),
  })
  await tick()
  const rows = await find(h.render(), 'DataPageHeader').props.onExport()
  const column = rows[0].indexOf('일치여부')
  assert.deepEqual(rows.slice(1).map(row => row[column]), cases.map(([, label]) => label))
  h.unmount()
})

test('settlement has no list export and keeps its existing bank download', async () => {
  const h = mount('LogisticsSettlementPage')
  await tick()
  find(h.render(), 'SearchFilter').props.onChange('no match')
  const tree = h.render()
  assert.equal(find(tree, 'DataPageHeader').props.onExport, undefined)
  assert.equal(h.calls.includes('settlements/all'), false)
  assert.equal(find(tree, 'button').props.children[1], '대량이체 엑셀 다운로드')
  assert.equal(h.calls.some(path => path.includes('/export')), false)
  h.unmount()
})

test('all-month parser rejects invalid months, amounts and bank data', async () => {
  for (const bad of [{ month: '2026-13' }, { mileage: -1 }, { bankCode: 'unknown' }]) {
    const h = mount('DataPageHeader', { request: () => [{ ...company('2026-08'), ...bad }] })
    await assert.rejects(h.api.getAllSettlements())
    h.unmount()
  }
})

test('export prevents duplicate downloads and ignores late responses after navigation or unmount', async () => {
  for (const leave of ['navigate', 'unmount', 'stay']) {
    const h = mount('DataPageHeader'), pending = Promise.withResolvers(), failures = []
    let count = 0
    const props = { title: '목록', titleId: 'title', onExport: () => { count++; return pending.promise }, onExportError: error => failures.push(error) }
    const button = find(h.render(props), 'button')
    const first = button.props.onClick()
    await button.props.onClick()
    assert.equal(count, 1)
    if (leave === 'navigate') h.window.location.pathname = '/other'
    if (leave === 'unmount') h.unmount()
    pending.resolve([['이름'], ['기사']]); await first
    assert.equal(h.downloads.length, leave === 'stay' ? 1 : 0)
    assert.deepEqual(failures, [])
    h.unmount()
  }
  const h = mount('DataPageHeader'), errors = []
  await find(h.render({ title: '목록', titleId: 'title', onExport: async () => { throw new Error('failed') }, onExportError: error => errors.push(error) }), 'button').props.onClick()
  assert.equal(errors.length, 1)
  assert.equal(h.downloads.length, 0)
  assert.equal(find(h.render({ title: '대시보드', titleId: 'title' }), 'button'), undefined)
  h.unmount()
})

test('infrastructure starts its date filter at the oldest station registration date', async () => {
  const h = mount('InfrastructureDataPage', { request: path => path === 'stations'
    ? [{ ...station('new', 'GS'), createdAt: '2026-11-20T01:00:00Z' }, { ...station('old', '농협'), createdAt: '2024-03-05T03:00:00Z' }]
    : [station('old', '농협')] })
  await tick(); h.render(); await tick()
  const range = find(h.render(), 'DateRangeFilter').props
  assert.equal(range.start, '2024-03-05')
  const ranged = h.calls.filter(path => path.startsWith('stations?'))
  assert.equal(ranged.length, 2)
  assert.equal(new URLSearchParams(ranged[1].split('?')[1]).get('createdFrom'), new Date('2024-03-05T00:00:00').toISOString())
  assert.equal(find(h.render(), 'DataTable').props.rows[0].pole, '농협')
  h.unmount()
})

test('infrastructure keeps a date range the admin chose before the oldest date arrives', async () => {
  let resolveAll
  const h = mount('InfrastructureDataPage', { request: path => path === 'stations'
    ? new Promise(resolve => { resolveAll = resolve })
    : [station('visible', 'GS')] })
  await tick()
  find(h.render(), 'DateRangeFilter').props.onChange({ start: '2026-06-01', end: '2026-06-30' })
  h.render(); await tick()
  resolveAll([{ ...station('old', 'GS'), createdAt: '2020-01-01T00:00:00Z' }])
  await tick()
  assert.deepEqual({ start: find(h.render(), 'DateRangeFilter').props.start, end: find(h.render(), 'DateRangeFilter').props.end }, { start: '2026-06-01', end: '2026-06-30' })
  h.unmount()
})
