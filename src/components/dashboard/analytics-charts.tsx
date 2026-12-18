"use client";

import { Empty } from "antd";
import dayjs from "dayjs";
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type ActivityPoint = { date: string; purchases: number; orders: number; production: number };
export type ChartSlice = { name: string; value: number; color: string };
export type BarDatum = { label: string; value: number; fullName?: string };

export const money = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN", maximumFractionDigits: 0 });

export function truncateLabel(value: string, maxLength = 26) {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

const STATUS_LABELS: Record<string, string> = { DRAFT: "Borrador", PENDING: "Pendiente", APPROVED: "Aprobado", REJECTED: "Rechazado", CANCELLED: "Cancelado", CONFIRMED: "Confirmado", IN_PRODUCTION: "En producción", READY: "Listo", DISPATCHED: "Despachado", RELEASED: "Liberada", IN_PROGRESS: "En proceso", COMPLETED: "Completada" };
const STATUS_COLORS: Record<string, string> = { DRAFT: "var(--info)", PENDING: "var(--warning)", APPROVED: "var(--success)", REJECTED: "var(--danger)", CANCELLED: "var(--muted)", CONFIRMED: "var(--chart-3)", IN_PRODUCTION: "var(--chart-5)", READY: "var(--chart-3)", DISPATCHED: "var(--success)", RELEASED: "var(--warning)", IN_PROGRESS: "var(--info)", COMPLETED: "var(--success)" };

export function statusSlices(statuses: Record<string, number>): ChartSlice[] {
  return Object.entries(statuses).filter(([, value]) => value > 0).map(([key, value]) => ({ name: STATUS_LABELS[key] ?? key, value, color: STATUS_COLORS[key] ?? "var(--muted)" }));
}

function useCompactCharts() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 560px)");
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return compact;
}

function useChartTheme() {
  return {
    axis: "var(--muted)",
    grid: "var(--line)",
    legend: { color: "var(--muted)", fontSize: 12 },
    tooltip: { backgroundColor: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, color: "var(--ink)", fontSize: 12 },
  };
}

export function ActivityLineChart({ data }: { data: ActivityPoint[] }) {
  const theme = useChartTheme();
  const compact = useCompactCharts();
  if (!data.length || data.every((point) => !point.purchases && !point.orders && !point.production)) return <Empty description="Sin actividad en el periodo" />;
  return <div className="chart-frame" role="img" aria-label="Actividad diaria de compras, pedidos y producción">
    <ResponsiveContainer width="100%" height={compact ? 220 : 280}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={theme.grid} />
        <XAxis dataKey="date" tickFormatter={(value) => dayjs(String(value)).format("DD/MM")} stroke={theme.axis} fontSize={12} minTickGap={24} />
        <YAxis allowDecimals={false} stroke={theme.axis} fontSize={12} />
        <Tooltip labelFormatter={(value) => dayjs(String(value)).format("DD/MM/YYYY")} contentStyle={theme.tooltip} />
        <Legend wrapperStyle={theme.legend} />
        <Line type="monotone" dataKey="purchases" name="Compras" stroke="var(--brand)" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="orders" name="Pedidos" stroke="var(--chart-4)" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="production" name="Producción" stroke="var(--chart-2)" strokeWidth={2} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  </div>;
}

export function DonutChart({ data, valueFormatter }: { data: ChartSlice[]; valueFormatter?: (value: number) => string }) {
  const theme = useChartTheme();
  const compact = useCompactCharts();
  const slices = data.filter((slice) => slice.value > 0);
  if (!slices.length) return <Empty description="Sin datos en el periodo" />;
  return <div className="chart-frame" role="img" aria-label={`Distribución: ${slices.map((slice) => slice.name).join(", ")}`}>
    <ResponsiveContainer width="100%" height={compact ? 220 : 260}>
      <PieChart>
        <Pie data={slices} dataKey="value" nameKey="name" innerRadius={58} outerRadius={92} paddingAngle={2} stroke="none">
          {slices.map((slice) => <Cell key={slice.name} fill={slice.color} />)}
        </Pie>
        <Tooltip formatter={(value) => (valueFormatter ? valueFormatter(Number(value)) : Number(value))} contentStyle={theme.tooltip} />
        <Legend verticalAlign="bottom" height={compact ? 52 : 44} wrapperStyle={theme.legend} />
      </PieChart>
    </ResponsiveContainer>
  </div>;
}

export function VerticalBarChart({ data, valueFormatter, color = "var(--brand)" }: { data: BarDatum[]; valueFormatter?: (value: number) => string; color?: string }) {
  const theme = useChartTheme();
  const compact = useCompactCharts();
  if (!data.length) return <Empty description="Sin datos en el periodo" />;
  return <div className="chart-frame" role="img" aria-label={`Gráfico de barras: ${data.map((item) => item.fullName ?? item.label).join(", ")}`}>
    <ResponsiveContainer width="100%" height={compact ? 220 : 260}>
      <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={theme.grid} vertical={false} />
        <XAxis dataKey="label" stroke={theme.axis} fontSize={12} tickLine={false} />
        <YAxis stroke={theme.axis} fontSize={12} tickFormatter={(value) => (valueFormatter ? valueFormatter(Number(value)) : String(value))} />
        <Tooltip formatter={(value) => (valueFormatter ? valueFormatter(Number(value)) : Number(value))} labelFormatter={(label, payload) => String((payload?.[0]?.payload as BarDatum | undefined)?.fullName ?? label)} contentStyle={theme.tooltip} />
        <Bar dataKey="value" fill={color} radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  </div>;
}

export function HorizontalBarChart({ data, valueFormatter, color = "var(--brand)" }: { data: BarDatum[]; valueFormatter?: (value: number) => string; color?: string }) {
  const theme = useChartTheme();
  const compact = useCompactCharts();
  if (!data.length) return <Empty description="Sin datos en el periodo" />;
  return <div className="chart-frame" role="img" aria-label={`Gráfico de barras: ${data.map((item) => item.fullName ?? item.label).join(", ")}`}>
    <ResponsiveContainer width="100%" height={compact ? Math.max(200, data.length * 32) : Math.max(240, data.length * 40)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={theme.grid} horizontal={false} />
        <XAxis type="number" stroke={theme.axis} fontSize={12} />
        <YAxis type="category" dataKey="label" width={compact ? 110 : 170} stroke={theme.axis} fontSize={12} tickLine={false} tickFormatter={(value) => truncateLabel(String(value), 26)} />
        <Tooltip formatter={(value) => (valueFormatter ? valueFormatter(Number(value)) : Number(value))} labelFormatter={(label, payload) => String((payload?.[0]?.payload as BarDatum | undefined)?.fullName ?? label)} contentStyle={theme.tooltip} />
        <Bar dataKey="value" fill={color} radius={[0, 6, 6, 0]} />
      </BarChart>
    </ResponsiveContainer>
  </div>;
}
