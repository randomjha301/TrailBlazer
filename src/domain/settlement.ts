type Balance = { memberId: string; netMinor: string };
type Transfer = { fromMemberId: string; toMemberId: string; amountMinor: string };

// Zero-sum prefixes in a member ordering are exactly the boundaries of its
// zero-sum components. Removing one member per mask maximizes those boundaries.
function exactComponents(amounts: bigint[]) {
  const size = 1 << amounts.length;
  const sums = Array<bigint>(size).fill(BigInt(0));
  const best = new Uint8Array(size);
  const selection = new Uint8Array(size);
  for (let mask = 1; mask < size; mask++) {
    const bit = mask & -mask;
    sums[mask] = sums[mask - bit] + amounts[31 - Math.clz32(bit)];
    let score = -1;
    for (let i = 0; i < amounts.length; i++) {
      if (!(mask & (1 << i))) continue;
      const candidate = best[mask - (1 << i)] + Number(sums[mask] === BigInt(0));
      if (candidate > score) {
        score = candidate;
        selection[mask] = i;
      }
    }
    best[mask] = score;
  }
  const groups: number[][] = [[]];
  for (let mask = size - 1; mask > 0;) {
    const member = selection[mask];
    groups.at(-1)!.push(member);
    mask -= 1 << member;
    if (mask && sums[mask] === BigInt(0)) groups.push([]);
  }
  return groups;
}

export function optimizeSettlement(input: Balance[]): { algorithm: "exact" | "greedy"; transfers: Transfer[] } {
  const members = input.map(({ memberId, netMinor }) => ({ memberId, amount: BigInt(netMinor) }))
    .filter(({ amount }) => amount !== BigInt(0)).sort((a, b) => a.memberId < b.memberId ? -1 : a.memberId > b.memberId ? 1 : 0);
  const amounts = members.map(({ amount }) => amount);
  if (new Set(members.map(({ memberId }) => memberId)).size !== members.length ||
    amounts.reduce((total, amount) => total + amount, BigInt(0)) !== BigInt(0)) throw new Error("Balances must reconcile.");
  const exact = members.length <= 10;
  const groups = exact ? exactComponents(amounts) : [members.map((_, index) => index)];
  const transfers: Transfer[] = [];
  for (const group of groups) {
    group.sort((a, b) => a - b);
    const debtors = group.filter((index) => amounts[index] < BigInt(0));
    const creditors = group.filter((index) => amounts[index] > BigInt(0));
    let next = 0;
    for (const from of debtors) {
      while (amounts[from] < BigInt(0)) {
        const to = creditors[next];
        const amount = -amounts[from] < amounts[to] ? -amounts[from] : amounts[to];
        transfers.push({ fromMemberId: members[from].memberId, toMemberId: members[to].memberId, amountMinor: amount.toString() });
        amounts[from] += amount;
        amounts[to] -= amount;
        if (!amounts[to]) next++;
      }
    }
  }
  return { algorithm: exact ? "exact" : "greedy", transfers };
}
