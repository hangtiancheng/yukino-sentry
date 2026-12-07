import type { ComponentType, ReactNode } from "react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: ReactNode;
  icon: ComponentType<{ className?: string }>;
  hint?: ReactNode;
  accent?: "error" | "cyan";
}

export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  accent,
}: StatCardProps) {
  return (
    <Card className="metric-card">
      <CardHeader>
        <div className="metric-top">
          <span>{label}</span>
          <div className={cn("metric-icon", accent && `metric-${accent}`)}>
            <Icon className="size-4" />
          </div>
        </div>
        <CardTitle className="metric-value">{value}</CardTitle>
        {hint && <p className="metric-hint">{hint}</p>}
      </CardHeader>
    </Card>
  );
}
