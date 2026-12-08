"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useLedgerWrite, type LedgerTransport } from "@/components/expenses/ledger-ui";
import { MAX_POLL_OPTIONS, pollInput, type PollSnapshot } from "@/contracts/polls";

export function PollBoard({ trip, data, transport }: { trip: string; data: PollSnapshot; transport?: LedgerTransport }) {
  const [creating, setCreating] = useState(false);
  const [optionCount, setOptionCount] = useState(2);
  const [notice, setNotice] = useState("");
  const { pending, error, setError, save } = useLedgerWrite(setNotice, transport);
  const path = `/trips/${trip}/polls`;

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const input = pollInput.safeParse({ question: fields.get("question"), options: fields.getAll("option").filter((item) => String(item).trim()) });
    if (!input.success) return setError(input.error.issues[0]?.message ?? "Check the poll options.");
    setNotice("");
    void save(path, "POST", input.data, "Poll created.").then((saved) => {
      if (saved) { setCreating(false); setOptionCount(2); }
    });
  }

  return <div className="reporting-stack">
    {notice && <p role="status" className="ledger-toast">{notice}</p>}
    {error && <p role="alert" className="ledger-error">{error}</p>}
    {!data.canCreate && data.polls.some((poll) => !poll.closed) &&
      <p className="account-description">Only active trip members can create polls or vote.</p>}
    {data.canCreate && !creating && <Button variant="secondary" onClick={() => setCreating(true)}>Create poll</Button>}
    {creating && data.canCreate && <section className="panel trip-panel">
      <div className="trip-panel-body"><form className="ledger-fields reporting-stack" onSubmit={create}>
        <label>Question<input name="question" maxLength={200} required /></label>
        {Array.from({ length: optionCount }, (_, i) => <label key={i}>Option {i + 1}
          <input name="option" maxLength={100} required={i < 2} /></label>)}
        <div className="ledger-actions">
          <Button type="button" variant="secondary" disabled={optionCount === MAX_POLL_OPTIONS || pending} onClick={() => setOptionCount((count) => count + 1)}>Add option</Button>
          <Button type="button" variant="ghost" disabled={pending} onClick={() => { setCreating(false); setOptionCount(2); setError(""); }}>Cancel</Button>
          <Button type="submit" disabled={pending}>Save poll</Button>
        </div>
      </form></div>
    </section>}
    {!data.polls.length && <p className="panel ledger-empty">{data.canCreate ? "No polls yet. Create one to ask the group." : "No polls have been created."}</p>}
    {data.polls.map((poll) => {
      const total = poll.options.reduce((sum, option) => sum + option.votes, 0);
      return <section className="panel trip-panel" key={poll.id}>
        <header className="trip-panel-heading"><h2>{poll.question}</h2><span className="ledger-pill">{poll.closed ? "Closed" : "Open"}</span></header>
        <div className="trip-panel-body reporting-stack">
          <p className="account-description">By {poll.creator} · {total} {total === 1 ? "vote" : "votes"}</p>
          <ul className="phase6-poll-options">
            {poll.options.map((option) => {
              const current = poll.myVote === option.id;
              const percent = total ? Math.round(option.votes * 100 / total) : 0;
              return <li key={option.id}>
                <div><strong>{option.text}</strong><span>{option.votes} · {percent}%{current ? " · Your vote" : ""}</span></div>
                <progress aria-label={`Vote share for ${option.text}`} value={percent} max={100} />
                {poll.canVote && !current && <Button variant="secondary" disabled={pending}
                  aria-label={`Vote for ${option.text}`} onClick={() => {
                    setNotice("");
                    void save(`${path}/${poll.id}/vote`, "PUT", { optionId: option.id }, "Vote saved.");
                  }}>{poll.myVote ? "Change vote" : "Vote"}</Button>}
              </li>;
            })}
          </ul>
          {poll.canClose && <details><summary>Close poll</summary><p>Close voting and keep these results.</p>
            <Button variant="secondary" disabled={pending} onClick={() => void save(`${path}/${poll.id}/close`, "POST", {}, "Poll closed.")}>Confirm close</Button>
          </details>}
        </div>
      </section>;
    })}
  </div>;
}
