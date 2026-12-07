import { useState } from "react";
import { FlaskConical, Monitor, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reportBrowserProbe } from "../crash/seeder";

export function ProbeControls({ refresh }: { refresh: () => void }) {
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");

  async function run(source: "browser" | "node") {
    setPending(true);
    setStatus("");
    try {
      if (source === "browser") {
        await reportBrowserProbe();
      } else {
        const response = await fetch("/__sentry-demo/node", { method: "POST" });
        if (response.status !== 202)
          throw new Error("Node.js probe unavailable");
      }
      refresh();
      setStatus(
        source === "browser"
          ? "Browser probe submitted."
          : "Node.js probe submitted.",
      );
    } catch {
      setStatus("Probe unavailable. Check the Vite dev server and collector.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="probe-controls">
      <div className="probe-copy">
        <FlaskConical size={18} />
        <div>
          <strong>Test signal delivery</strong>
          <p>Vite dev mode also generates random test errors.</p>
        </div>
      </div>
      <div className="probe-actions">
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => void run("browser")}
        >
          <Monitor /> Browser probe
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => void run("node")}
        >
          <Server /> Node.js probe
        </Button>
      </div>
      {status && (
        <p className="probe-status" role="status">
          {status}
        </p>
      )}
    </div>
  );
}
