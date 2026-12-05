// Cài đặt kho và quỹ: tên, loại, cách nạp, thứ tự ưu tiên, kèm dòng kiểm tra cấu hình
// ("với thu nhập X, kế hoạch dùng hết Y, dư hoặc thiếu Z") tính lại ngay khi sửa số.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Icon from '../../../components/Icon.jsx'
import { Button, Row, Section, Segmented, SelectRow, Switch } from '../../../components/ui.jsx'
import { todayISO } from '../../../lib/format.js'
import { useFinance, addFund, addTxn, addVault, removeFund, removeVault, saveFund, saveVault, setDefaultFund, setPriorities, setRefIncome } from '../store.js'
import { pickDefault, planCheck } from '../allocate.ts'
import { deactivateCheck } from '../debt.ts'
import { formatVnd, formatPct } from '../money.ts'
import { T, fmt } from '../strings.js'
import { Dot, MoneyField, openSheet, pickFund } from '../parts.jsx'
import { MAIN_VAULT } from './Overview.jsx'

function PlanLine({ income, funds }) {
  const c = planCheck(income, funds)
  const def = funds.find(f => f.id === pickDefault(funds))
  const tail = c.diff > 0 ? fmt(T.planRest, formatVnd(c.diff), def?.name || '?') : c.diff < 0 ? fmt(T.planShort, formatVnd(-c.diff)) : T.planExact
  return <div className={'fin-plan' + (c.diff < 0 ? ' bad' : '')} role="status" aria-live="polite">
    <div>{fmt(T.planCheck, formatVnd(c.income), formatVnd(c.used), tail)}</div>
    <div className="fin-plan-s">{fmt(T.planDetail, formatVnd(c.fixed), formatPct(c.percent), formatVnd(c.percentAmount))}</div>
  </div>
}

const ruleOf = f => (f.fill === 'fixed' ? formatVnd(f.value) + T.perMonth : formatPct(f.value))

export default function Settings() {
  const nav = useNavigate()
  const fin = useFinance()
  const [params] = useSearchParams()
  const [income, setIncome] = useState(fin.refIncome)
  useEffect(() => {
    const id = params.get('fund')
    const f = id && fin.fundById.get(id)
    if (f) editFund(f, fin)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const byPriority = useMemo(() => [...fin.funds].filter(f => f.active).sort((a, b) => (a.fill === b.fill ? 0 : a.fill === 'fixed' ? -1 : 1) || a.priority - b.priority || a.sort - b.sort), [fin.funds])
  const move = (i, dir) => {
    const ids = byPriority.map(f => f.id)
    const j = i + dir
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    setPriorities(fin.funds, ids)
  }

  return <div className="fin fin-settings">
    <div className="hdr"><button className="iconbtn" data-back="/money" onClick={() => nav('/money')} aria-label={T.back}><Icon name="chevronLeft" /></button>
      <div style={{ flex: 1, marginInlineStart: 12, minWidth: 0 }}><h1>{T.settings}</h1></div></div>

    <section className="card">
      <label className="fin-label" htmlFor="fin-ref">{T.refIncome}</label>
      <MoneyField id="fin-ref" value={income} onChange={v => { setIncome(v); if (v) setRefIncome(v) }} />
      <PlanLine income={income} funds={fin.funds} />
    </section>

    {fin.vaults.map(v => {
      const fs = fin.funds.filter(f => f.vault === v.id)
      return <Section key={v.id} title={<><Dot color={v.color} />{v.name}</>}>
        {fs.map(f => <Row key={f.id} title={f.name + (f.isDefault ? ' ★' : '')}
          subtitle={T.kinds[f.kind] + ' · ' + T.fills[f.fill].toLowerCase() + (f.active ? '' : ' · ' + T.inactive.toLowerCase())}
          value={ruleOf(f)} accessory="chevron" className={f.active ? '' : 'fin-off'} onClick={() => editFund(f, fin)} />)}
        <Row icon="plus" title={T.addFund} onClick={() => editFund({ id: null, vault: v.id, name: '', kind: 'spend', fill: 'fixed', value: 0, priority: fin.funds.length + 1, sort: fin.funds.length + 1, active: true }, fin)} />
        <Row icon="pencil" title={T.vaultName} value={v.name} onClick={() => editVault(v, fin)} />
      </Section>
    })}
    <Button icon="plus" onClick={() => editVault({ id: null, name: '', sort: fin.vaults.length + 1 }, fin)}>{T.addVault}</Button>

    <Section title={T.priority} footer={T.priorityHint}>
      {byPriority.map((f, i) => <div key={f.id} className="lrow fin-prio">
        <span className="fin-prio-n">{i + 1}</span>
        <span className="lrow-m"><span className="lrow-t">{f.name}</span><span className="lrow-s">{ruleOf(f)}</span></span>
        <button className="iconbtn sm" disabled={i === 0 || byPriority[i - 1].fill !== f.fill} onClick={() => move(i, -1)} aria-label={T.up + ': ' + f.name}><Icon name="chevronUp" /></button>
        <button className="iconbtn sm" disabled={i === byPriority.length - 1 || byPriority[i + 1].fill !== f.fill} onClick={() => move(i, 1)} aria-label={T.down + ': ' + f.name}><Icon name="chevronDown" /></button>
      </div>)}
    </Section>
  </div>
}

function editVault(v, fin) {
  openSheet(close => <VaultSheet v={v} fin={fin} close={close} />)
}

function VaultSheet({ v, fin, close }) {
  const [name, setName] = useState(v.name)
  const hasFunds = v.id && fin.funds.some(f => f.vault === v.id)
  return <>
    <h3>{v.id ? T.vaultName : T.newVault}</h3>
    <input className="field" value={name} onChange={e => setName(e.target.value)} maxLength={60} aria-label={T.vaultName} autoFocus />
    <div style={{ height: 12 }} />
    <Button variant="primary" disabled={!name.trim()} onClick={() => { close(); if (v.id) saveVault(v, { name: name.trim() }); else addVault(name.trim(), v.sort) }}>{T.save}</Button>
    {v.id && <>
      <div style={{ height: 8 }} />
      <Button variant="danger" disabled={hasFunds} onClick={() => { close(); removeVault(v) }}>{T.deleteVault}</Button>
      {hasFunds && <p className="fin-hint">{T.deleteVaultHasFunds}</p>}
    </>}
    <div style={{ height: 8 }} />
  </>
}

function editFund(f, fin) {
  openSheet(close => <FundSheet f={f} fin={fin} close={close} />)
}

function FundSheet({ f, fin, close }) {
  const [x, setX] = useState(() => ({ ...f, targetRuleOn: !!f.targetRule }))
  const set = patch => setX(s => ({ ...s, ...patch }))
  const isNew = !f.id
  const bal = f.id ? fin.balances[f.id] || 0 : 0
  const hasTxns = !!f.id && fin.txns.some(t => t.fund === f.id || t.to === f.id || (t.alloc || []).some(l => l.fund === f.id))
  const pct = x.fill === 'percent'
  const draft = () => {
    const out = { vault: x.vault, name: x.name.trim(), kind: x.kind, fill: x.fill, value: pct ? Math.max(0, Math.round(Number(x.value) * 100) / 100 || 0) : Math.max(0, Math.round(Number(x.value) || 0)), priority: x.priority, sort: x.sort, active: x.active }
    if (x.kind === 'spend') { out.rollover = x.rollover || 'keep'; if (x.unitPrice) { out.unitPrice = x.unitPrice; out.unitLabel = (x.unitLabel || '').trim() } }
    if (x.kind === 'save') { if (x.targetRuleOn) out.targetRule = { months: Math.max(1, Math.round(Number(x.targetRule?.months) || 3)), vault: x.targetRule?.vault || MAIN_VAULT }; else if (x.target) out.target = x.target }
    if (x.kind === 'debt' && x.debtOpening != null) out.debtOpening = x.debtOpening
    if (f.isDefault) out.isDefault = true
    if (f.note) out.note = f.note
    return out
  }
  // Kiểm tra cấu hình với chính bản đang sửa.
  const preview = useMemo(() => {
    const d = { ...draft(), id: f.id || 'new' }
    return isNew ? [...fin.funds, d] : fin.funds.map(o => (o.id === f.id ? d : o))
  }, [x]) // eslint-disable-line react-hooks/exhaustive-deps

  const commit = () => {
    const d = draft()
    if (isNew) { addFund(d); close(); return }
    const turningOff = f.active && !d.active
    if (turningOff && bal !== 0) {
      close()
      openSheet(c2 => <DeactivateSheet f={f} fin={fin} bal={bal} close={c2} onDone={() => saveFund(f, d)} />, { kind: 'center' })
      return
    }
    saveFund(f, d)
    close()
  }
  const chk = deactivateCheck(f, bal)
  const vaultOpts = fin.vaults.map(v => ({ value: v.id, label: v.name }))

  return <>
    <h3>{isNew ? T.newFund : T.editFund}</h3>
    <input className="field" value={x.name} onChange={e => set({ name: e.target.value })} maxLength={80} placeholder={T.name} aria-label={T.name} />
    <div className="sect"><div className="sect-b">
      <SelectRow title={T.vault} value={x.vault} options={vaultOpts} onChange={v => set({ vault: v })} />
    </div></div>
    <div className="fin-label">{T.kind}</div>
    <Segmented options={['spend', 'save', 'debt', 'invest'].map(k => ({ value: k, label: T.kinds[k] }))} value={x.kind} onChange={k => set({ kind: k })} />
    <div className="fin-label">{T.fill}</div>
    <Segmented options={['fixed', 'percent'].map(k => ({ value: k, label: T.fills[k] }))} value={x.fill}
      onChange={k => set({ fill: k, value: k === x.fill ? x.value : k === 'percent' ? 0 : 0 })} />
    <label className="fin-label" htmlFor="fin-val">{pct ? T.percentValue : T.fixedValue}</label>
    {pct ? <input id="fin-val" className="field" inputMode="decimal" value={String(x.value).replace('.', ',')}
      onChange={e => set({ value: e.target.value.replace(',', '.').replace(/[^\d.]/g, '') })} />
      : <MoneyField id="fin-val" key={'v' + x.fill} value={Number(x.value) || 0} onChange={v => set({ value: v })} />}

    {x.kind === 'spend' && <>
      <label className="fin-label" htmlFor="fin-up">{T.unitPrice}</label>
      <div className="fin-row2">
        <MoneyField id="fin-up" value={x.unitPrice || 0} onChange={v => set({ unitPrice: v })} />
        <input className="field" value={x.unitLabel || ''} onChange={e => set({ unitLabel: e.target.value })} maxLength={20} placeholder={T.unitLabel} aria-label={T.unitLabel} />
      </div>
      <div className="sect"><div className="sect-b">
        <SelectRow title={T.rollover} value={x.rollover || 'keep'} options={['keep', 'sweep'].map(k => ({ value: k, label: T.rollovers[k] }))} onChange={v => set({ rollover: v })} stackedValue />
      </div></div>
    </>}
    {x.kind === 'save' && <div className="sect"><div className="sect-b">
      <Row title={T.targetRuleOn}><Switch checked={x.targetRuleOn} onChange={v => set({ targetRuleOn: v, targetRule: v ? (x.targetRule || { months: 3, vault: MAIN_VAULT }) : x.targetRule })} /></Row>
      {x.targetRuleOn
        ? <Row title={T.targetMonths}><input className="field fin-small" inputMode="numeric" value={x.targetRule?.months ?? 3} onChange={e => set({ targetRule: { ...(x.targetRule || { vault: MAIN_VAULT }), months: Number(e.target.value.replace(/\D/g, '')) || '' } })} aria-label={T.targetMonths} /></Row>
        : <Row title={T.targetAmount}><MoneyField value={x.target || 0} onChange={v => set({ target: v })} aria-label={T.targetAmount} /></Row>}
    </div></div>}
    {x.kind === 'debt' && <>
      <label className="fin-label" htmlFor="fin-debt">{T.debtOpening}</label>
      <MoneyField id="fin-debt" value={x.debtOpening || 0} onChange={v => set({ debtOpening: v || undefined })} placeholder={T.needsOpening} />
    </>}

    {!isNew && <div className="sect"><div className="sect-b">
      <Row title={T.isDefault} subtitle={T.isDefaultHint}>
        <Switch checked={!!f.isDefault} disabled={!!f.isDefault || !x.active} onChange={() => { close(); setDefaultFund(fin.funds, f.id) }} />
      </Row>
      <Row title={T.active} subtitle={chk.ok ? T.inactiveHint : T.defaultCannotOff}>
        <Switch checked={x.active} disabled={!chk.ok && x.active} onChange={v => set({ active: v })} />
      </Row>
    </div></div>}

    <PlanLine income={fin.refIncome} funds={preview} />
    <Button variant="primary" disabled={!x.name.trim()} onClick={commit}>{T.save}</Button>
    {!isNew && <>
      <div style={{ height: 8 }} />
      <Button variant="danger" icon="trash" disabled={hasTxns || f.isDefault} onClick={() => { close(); removeFund(f) }}>{T.deleteFund}</Button>
      {hasTxns && <p className="fin-hint">{T.deleteFundHasTxns}</p>}
    </>}
    <div style={{ height: 8 }} />
  </>
}

/** Tắt một quỹ còn số dư: chuyển số dư sang quỹ khác rồi tắt, hoặc tắt và giữ số dư. */
function DeactivateSheet({ f, fin, bal, close, onDone }) {
  const move = () => pickFund({
    fin, exclude: f.id, title: T.to, onPick: to => {
      // Số dư dương: chuyển đi; âm: lấy từ quỹ kia bù về 0.
      if (bal > 0) addTxn({ type: 'transfer', amount: bal, fund: f.id, to, d: todayISO(), note: T.sweepNote }, { quiet: true })
      else addTxn({ type: 'transfer', amount: -bal, fund: to, to: f.id, d: todayISO(), note: T.sweepNote }, { quiet: true })
      onDone()
      close()
    },
  })
  return <div style={{ textAlign: 'center' }}>
    <h3 style={{ marginBottom: 8 }}>{f.name}</h3>
    <div className="muted" style={{ marginBottom: 18, lineHeight: 1.5 }}>{fmt(T.deactivateWithBalance, formatVnd(bal))}</div>
    <Button variant="primary" onClick={move}>{T.deactivateMove}</Button>
    <div style={{ height: 8 }} />
    <Button onClick={() => { close(); onDone() }}>{T.deactivateKeep}</Button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={close}>{T.cancel}</Button>
  </div>
}
