"use client";

/**
 * The Recharts parts of chat widgets. Lazy-loaded by `view.tsx`, so the chat panel only pulls
 * Recharts in once a chart is shown. No translations in here: labels and tooltips come ready-made.
 */
import { useReducedMotion } from "motion/react";
import { Bar, BarChart, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type BarPoint = { label: string; value: number; today: boolean; tip: string };
export type MoodPoint = { label: string; mood: number | null; tip: string };

const HEIGHT = 140;
const TICK = { fontSize: 11, fill: "var(--muted-foreground)" };

type TipProps = { active?: boolean; payload?: { payload?: { tip?: string } }[] };

function Tip({ active, payload }: TipProps) {
  const tip = payload?.[0]?.payload?.tip;
  if (!active || !tip) return null;
  return (
    <div className="rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-sm">{tip}</div>
  );
}

export function BarsChart({ data, label }: { data: BarPoint[]; label: string }) {
  const reduced = useReducedMotion() ?? false;
  // A month of bars is too many labels: show about every fifth.
  const every = data.length > 10 ? 4 : 0;
  return (
    <div role="img" aria-label={label} style={{ height: HEIGHT }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
          <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={{ stroke: "var(--border)" }} interval={every} />
          <Tooltip content={<Tip />} cursor={{ fill: "var(--accent)", opacity: 0.6 }} isAnimationActive={false} />
          <Bar dataKey="value" radius={[3, 3, 0, 0]} isAnimationActive={!reduced} minPointSize={2}>
            {data.map((d, i) => (
              <Cell key={i} fill="var(--primary)" fillOpacity={d.today ? 1 : 0.45} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MoodChart({ data, label }: { data: MoodPoint[]; label: string }) {
  const reduced = useReducedMotion() ?? false;
  const every = data.length > 10 ? 4 : 0;
  return (
    <div role="img" aria-label={label} style={{ height: HEIGHT }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
          <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={{ stroke: "var(--border)" }} interval={every} />
          <YAxis hide domain={[1, 5]} />
          <Tooltip content={<Tip />} cursor={{ stroke: "var(--border)" }} isAnimationActive={false} />
          <Line
            type="monotone"
            dataKey="mood"
            stroke="var(--primary)"
            strokeWidth={2}
            connectNulls={false}
            dot={{ r: 3, fill: "var(--primary)", stroke: "var(--primary)" }}
            activeDot={{ r: 4 }}
            isAnimationActive={!reduced}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
