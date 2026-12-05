// Màn "Các kho": thẻ kho chạm để mở các quỹ; mỗi quỹ có số dư, đã chi tháng này, thanh tiến độ.
// Trên cùng: còn tiêu được hôm nay, nút ghi Chi / Thu / Chuyển, hàng nút chi nhanh theo đơn giá,
// và những việc cần để ý (quỹ âm, quỹ nợ chưa có dư nợ ban đầu).
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '../../../components/Icon.jsx'
import { Button } from '../../../components/ui.jsx'
import { todayISO } from '../../../lib/format.js'
import FinIcon from '../FinIcon.jsx'
import { useFinance, addTxn, saveFund } from '../store.js'
import { filledByFund, perDay, spentInMonth, targetOf, unitsLeft } from '../balance.ts'
import { debtStatus, redirectFill, redirectTargets } from '../debt.ts'
import { monthOf } from '../model.ts'
import { formatVnd, shortVnd, formatMonth } from '../money.ts'
import { T, fmt } from '../strings.js'
import { Dot, askAmount, openSheet } from '../parts.jsx'

export const MAIN_VAULT = 'v-sinhhoat'

function Bar({ pct, tone }) {
  const w = Math.max(0, Math.min(100, pct || 0))
  return <div className="fin-bar" aria-hidden="true"><span className={tone || ''} style={{ width: w + '%' }} /></div>
}

/** Dòng phụ và thanh tiến độ của một quỹ, theo loại quỹ. */
function fundInfo(f, fin, ctx) {
  const bal = fin.balances[f.id] || 0
  if (f.kind === 'debt') {
    const s = debtStatus(f, fin.txns, ctx.today)
    if (s.needsOpening) return { sub: T.needsOpening, warn: true, debt: s }
    if (s.done) return { sub: T.debtDone, pct: 100, tone: 'ok', debt: s }
    return {
      sub: T.debtLeft + ' ' + formatVnd(s.remaining) + (s.payoffMonth ? ' · ' + T.payoff.toLowerCase() + ' ' + s.payoffMonth.slice(5) + '/' + s.payoffMonth.slice(0, 4) : ''),
      pct: s.opening ? (s.paid / s.opening) * 100 : 0, debt: s,
    }
  }
  if (f.kind === 'save') {
    const tg = targetOf(f, fin.funds, fin.txns, ctx.today, bal)
    if (tg) return { sub: T.target + ' ' + formatVnd(tg.target) + ' · ' + tg.pct + '%', pct: tg.pct }
    return { sub: '' }
  }
  if (f.kind === 'invest') {
    const put = fin.txns.reduce((s, t) => s + (t.type === 'income' ? (t.alloc || []).filter(l => l.fund === f.id).reduce((a, l) => a + l.amount, 0) : t.type === 'transfer' && t.to === f.id ? t.amount : 0), 0)
    return { sub: T.invested + ' ' + formatVnd(put) }
  }
  const spent = ctx.spent[f.id] || 0
  const filled = ctx.filled[f.id] || (f.fill === 'fixed' ? f.value : 0)
  const units = unitsLeft(bal, f.unitPrice)
  const parts = [T.spentMonth + ' ' + formatVnd(spent)]
  if (units != null) parts.push(T.left + ' ' + units + ' ' + (f.unitLabel || ''))
  return { sub: parts.join(' · '), pct: filled > 0 ? (spent / filled) * 100 : 0, tone: spent > filled && filled > 0 ? 'bad' : '' }
}

export default function Overview() {
  const nav = useNavigate()
  const fin = useFinance()
  const today = todayISO()
  const ym = monthOf(today)
  const ctx = { today, spent: spentInMonth(fin.txns, ym), filled: filledByFund(fin.txns, ym) }
  const [open, setOpen] = useState(() => new Set([MAIN_VAULT]))
  const toggle = id => setOpen(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const total = fin.funds.reduce((s, f) => s + (fin.balances[f.id] || 0), 0)
  const daily = fin.funds.filter(f => f.vault === MAIN_VAULT && f.kind === 'spend' && f.active)
  const canSpend = daily.reduce((s, f) => s + perDay(fin.balances[f.id] || 0, today), 0)
  const spentToday = fin.txns.filter(t => t.type === 'expense' && t.d === today).reduce((s, t) => s + t.amount, 0)
  const quick = fin.funds.filter(f => f.active && f.unitPrice)
  const negatives = fin.funds.filter(f => (fin.balances[f.id] || 0) < 0)
  const debtsToOpen = fin.funds.filter(f => f.active && f.kind === 'debt' && f.debtOpening == null)
  const debtsDone = fin.funds.filter(f => f.active && f.kind === 'debt' && f.fill === 'fixed' && f.value > 0 && f.debtOpening != null && debtStatus(f, fin.txns, today).done)

  const quickSpend = f => addTxn({ type: 'expense', amount: f.unitPrice, fund: f.id, units: 1, d: today, note: '+1 ' + (f.unitLabel || '') },
    { message: fmt('{0}: +1 {1}, {2}', f.name, f.unitLabel || '', formatVnd(f.unitPrice)) })

  return <div className="fin">
    <div className="hdr">
      <div style={{ flex: 1, minWidth: 0 }}><h1>{T.title}</h1>
        <div className="sub">{T.total} {formatVnd(total)}</div></div>
      <button className="iconbtn" onClick={() => nav('/money/settings')} aria-label={T.settings}><Icon name="gear" /></button>
    </div>

    <section className="card fin-today" aria-labelledby="fin-today-t">
      <div className="fin-today-k" id="fin-today-t">{T.canSpendToday}</div>
      <div className={'fin-today-v' + (canSpend <= 0 ? ' fin-neg' : '')}>{formatVnd(canSpend)}</div>
      <div className="fin-today-s">{formatVnd(spentToday)} {T.spentToday} · {formatMonth(ym)}</div>
      <div className="fin-actions">
        <Button variant="primary" icon="minus" onClick={() => nav('/money/add?type=expense')}>{T.expense}</Button>
        <Button variant="tinted" icon="plus" onClick={() => nav('/money/add?type=income')}>{T.income}</Button>
        <button className="btn tinted" onClick={() => nav('/money/add?type=transfer')}><FinIcon name="arrowsLR" /><span>{T.transfer}</span></button>
      </div>
    </section>

    {quick.length > 0 && <section className="fin-quick" aria-label={T.quick}>
      {quick.map(f => {
        const units = unitsLeft(fin.balances[f.id] || 0, f.unitPrice)
        return <button key={f.id} type="button" className="fin-qbtn" onClick={() => quickSpend(f)}>
          <span className="fin-qbtn-t">+1 {f.unitLabel} · {shortVnd(f.unitPrice)}</span>
          <span className={'fin-qbtn-s' + (units === 0 ? ' fin-neg' : '')}>{T.left} {units} {f.unitLabel}</span>
        </button>
      })}
      <button type="button" className="fin-qbtn fin-qbtn-ledger" onClick={() => nav('/money/ledger')}>
        <span className="fin-qbtn-t"><FinIcon name="receipt" /> Sổ</span>
        <span className="fin-qbtn-s">{fin.txns.length} giao dịch</span>
      </button>
    </section>}

    {negatives.length > 0 && <section className="card fin-alert" role="status">
      <div className="fin-alert-t"><Icon name="warning" />{T.negative}</div>
      {negatives.map(f => <div key={f.id} className="fin-alert-row">
        <span>{f.name} <b className="fin-neg">{formatVnd(fin.balances[f.id] || 0)}</b></span>
        <Button size="sm" onClick={() => nav('/money/add?type=transfer&to=' + f.id)}>{T.moveMoney}</Button>
      </div>)}
      <div className="fin-alert-s">{T.negativeHint}</div>
    </section>}

    {debtsToOpen.map(f => <section key={f.id} className="card fin-alert" role="status">
      <div className="fin-alert-t"><Icon name="info" />{f.name}: {T.needsOpening.toLowerCase()}</div>
      <div className="fin-alert-s">{T.needsOpeningHint}</div>
      <Button size="sm" variant="tinted" onClick={() => askAmount({ title: T.debtOpening + ' · ' + f.name, value: 0, allowZero: false, onSave: v => saveFund(f, { debtOpening: v }) })}>{T.needsOpening}</Button>
    </section>)}

    {debtsDone.map(f => <DebtDone key={f.id} f={f} fin={fin} />)}

    {fin.vaults.map(v => {
      const fs = fin.funds.filter(f => f.vault === v.id && (f.active || (fin.balances[f.id] || 0) !== 0))
      const sum = fs.reduce((s, f) => s + (fin.balances[f.id] || 0), 0)
      const isOpen = open.has(v.id)
      return <section key={v.id} className="card fin-vault">
        <button className="fin-vault-h" onClick={() => toggle(v.id)} aria-expanded={isOpen}>
          <Dot color={v.color} />
          <span className="fin-vault-n">{v.name}<span className="fin-vault-c">{fs.length} quỹ</span></span>
          <span className={'fin-vault-v' + (sum < 0 ? ' fin-neg' : '')}>{formatVnd(sum)}</span>
          <Icon name={isOpen ? 'chevronUp' : 'chevronDown'} className="fin-vault-i" />
        </button>
        {isOpen && <div className="fin-funds">
          {fs.map(f => {
            const bal = fin.balances[f.id] || 0
            const info = fundInfo(f, fin, ctx)
            return <button key={f.id} className={'fin-fund' + (f.active ? '' : ' off')} onClick={() => openFund(f, fin, nav)}>
              <span className="fin-fund-top">
                <span className="fin-fund-n">{f.name}<span className="fin-kind">{T.kinds[f.kind]}</span></span>
                <span className={'fin-fund-v' + (bal < 0 ? ' fin-neg' : '')}>{formatVnd(bal)}</span>
              </span>
              {info.sub && <span className={'fin-fund-s' + (info.warn ? ' fin-warn' : '')}>{info.sub}</span>}
              {info.pct != null && <Bar pct={info.pct} tone={info.tone} />}
            </button>
          })}
          {!fs.length && <div className="fin-empty">Chưa có quỹ nào.</div>}
        </div>}
      </section>
    })}
  </div>
}

/** Quỹ nợ đã trả xong mà vẫn nạp hằng tháng: hỏi dời khoản nạp sang quỹ nào. */
function DebtDone({ f, fin }) {
  const targets = redirectTargets(f, fin.funds)
  return <section className="card fin-alert ok" role="status">
    <div className="fin-alert-t"><Icon name="checkCircle" />{f.name}: {T.debtDone.toLowerCase()}</div>
    <div className="fin-alert-s">{fmt(T.redirectAsk, formatVnd(f.value))}</div>
    <div className="chips wrap">{targets.map(to => <button key={to.id} className="chip" onClick={() => {
      const p = redirectFill(f, to)
      saveFund(to, p.to)
      saveFund(f, p.from)
    }}>{to.name}</button>)}</div>
  </section>
}

function openFund(f, fin, nav) {
  openSheet(close => <FundSheet f={f} fin={fin} nav={nav} close={close} />)
}

function FundSheet({ f, fin, nav, close }) {
  const bal = fin.balances[f.id] || 0
  const today = todayISO()
  const debt = f.kind === 'debt' ? debtStatus(f, fin.txns, today) : null
  const go = path => { close(); nav(path) }
  const vault = fin.vaultById.get(f.vault)
  return <>
    <h3>{f.name}</h3>
    <div className="fin-sheet-kv">
      <span>{T.balance}</span><b className={bal < 0 ? 'fin-neg' : ''}>{formatVnd(bal)}</b>
      <span>{T.vault}</span><b>{vault?.name || '?'}</b>
      <span>{T.fill}</span><b>{f.fill === 'fixed' ? formatVnd(f.value) + T.perMonth : String(f.value).replace('.', ',') + '%'}</b>
      {f.unitPrice ? <><span>{T.unitPrice}</span><b>{formatVnd(f.unitPrice)} / {f.unitLabel}</b></> : null}
      {debt && !debt.needsOpening && <>
        <span>{T.debtOpening}</span><b>{formatVnd(debt.opening)}</b>
        <span>{T.debtPaid}</span><b>{formatVnd(debt.paid)}</b>
        <span>{T.debtLeft}</span><b>{formatVnd(debt.remaining)}</b>
        {debt.payoffMonth && <><span>{T.payoff}</span><b>{debt.payoffMonth.slice(5)}/{debt.payoffMonth.slice(0, 4)}</b></>}
      </>}
    </div>
    {f.note && <p className="fin-hint">{f.note}</p>}
    {debt && <Button variant={debt.needsOpening ? 'tinted' : 'plain'} onClick={() => { close(); askAmount({ title: T.debtOpening, value: debt.opening, onSave: v => saveFund(f, { debtOpening: v }) }) }}>
      {debt.needsOpening ? T.needsOpening : T.debtOpening}</Button>}
    <div className="fin-sheet-btns">
      <Button variant="primary" icon="minus" onClick={() => go('/money/add?type=expense&fund=' + f.id)}>{T.expense}</Button>
      <Button variant="tinted" onClick={() => go('/money/add?type=transfer&from=' + f.id)}>{T.transfer}</Button>
      <Button variant="tinted" onClick={() => go('/money/ledger?fund=' + f.id)}>{T.ledger}</Button>
      <Button onClick={() => go('/money/settings?fund=' + f.id)} icon="pencil">{T.editFund}</Button>
    </div>
    <div style={{ height: 8 }} />
  </>
}
