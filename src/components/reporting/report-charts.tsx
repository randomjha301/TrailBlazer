"use client";

import { useRouter } from "next/navigation";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

export type ChartDatum = { label: string; value: number; amount: string; href?: string; fill?: string; second?: number; secondAmount?: string };
const actual = "#7153d5";
const secondary = "#258a77";
const grid = "#e5e1ee";
const tick = { fontSize: 11, fill: "#61596f" };

function ChartTooltip({ active, payload }: { active?: boolean; payload?: ReadonlyArray<{ payload?: ChartDatum; name?: string; dataKey?: string | number }> }) {
  if (!active || !payload?.length) return null;
  return <div className="reporting-tooltip">{payload.map((item, index) =>
    <p key={index}>{item.payload?.label} · {item.name ?? "Amount"} <strong>
      {item.dataKey === "second" ? item.payload?.secondAmount : item.payload?.amount}
    </strong></p>)}</div>;
}

export function CategoryChart({ rows, total }: { rows: ChartDatum[]; total: string }) {
  const router = useRouter();
  return <div className="reporting-donut">
    <ResponsiveContainer width="100%" height={230} minWidth={0}>
      <PieChart accessibilityLayer>
        <Pie name="Spend" data={rows} dataKey="value" nameKey="label" innerRadius="60%" outerRadius="89%"
          paddingAngle={2} isAnimationActive={false}
          onClick={(entry) => { if (typeof entry.payload?.href === "string") router.push(entry.payload.href); }} />
        <Tooltip content={<ChartTooltip />} />
      </PieChart>
    </ResponsiveContainer>
    <div className="reporting-donut-center"><strong>{total}</strong><small>Total</small></div>
  </div>;
}

export function TrendChart({ rows, cumulative = false, budget }: { rows: ChartDatum[]; cumulative?: boolean; budget?: number }) {
  const router = useRouter();
  return <ResponsiveContainer width="100%" height={245} minWidth={0}>
    {cumulative ? <AreaChart data={rows} accessibilityLayer margin={{ left: 5, right: 14, top: 18 }}>
      <CartesianGrid stroke={grid} vertical={false} />
      <XAxis dataKey="label" tick={tick} minTickGap={22} />
      <YAxis tick={tick} tickFormatter={(value) => Intl.NumberFormat("en", { notation: "compact" }).format(value)} />
      <Tooltip content={<ChartTooltip />} />
      <Area name="Cumulative spend" dataKey="value" stroke={actual} strokeWidth={2} fill="#ece5ff" isAnimationActive={false} />
      {budget !== undefined && <ReferenceLine y={budget} stroke="#258a77" strokeWidth={2} strokeDasharray="4 4" ifOverflow="extendDomain" label="Budget" />}
    </AreaChart> : <BarChart data={rows} accessibilityLayer margin={{ left: 5, right: 14, top: 18 }}>
      <CartesianGrid stroke={grid} vertical={false} />
      <XAxis dataKey="label" tick={tick} minTickGap={22} />
      <YAxis tick={tick} tickFormatter={(value) => Intl.NumberFormat("en", { notation: "compact" }).format(value)} />
      <Tooltip content={<ChartTooltip />} />
      <Bar name="Daily spend" dataKey="value" fill={actual} radius={[6, 6, 0, 0]} isAnimationActive={false}
        onClick={(entry) => { if (typeof entry.payload?.href === "string") router.push(entry.payload.href); }} />
    </BarChart>}
  </ResponsiveContainer>;
}

export function ComparisonChart({ rows, labels, estimate = false }: { rows: ChartDatum[]; labels: [string, string]; estimate?: boolean }) {
  return <ResponsiveContainer width="100%" height={Math.max(135, rows.length * 46 + 44)} minWidth={0}>
    <BarChart data={rows} layout="vertical" accessibilityLayer margin={{ left: 5, right: 14, top: 10 }}>
      <CartesianGrid stroke={grid} horizontal={false} />
      <XAxis type="number" tick={tick} tickFormatter={(value) => Intl.NumberFormat("en", { notation: "compact" }).format(value)} />
      <YAxis type="category" dataKey="label" tick={tick} width={115} interval={0} tickFormatter={(name) => name.length > 18 ? `${name.slice(0, 16)}…` : name} />
      <Tooltip content={<ChartTooltip />} />
      <Bar name={labels[0]} dataKey="value" fill={estimate ? "#8191a8" : actual} radius={[0, 5, 5, 0]} isAnimationActive={false} />
      <Bar name={labels[1]} dataKey="second" fill={estimate ? actual : secondary} radius={[0, 5, 5, 0]} isAnimationActive={false} />
    </BarChart>
  </ResponsiveContainer>;
}
