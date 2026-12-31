import { createRoot } from "@yukino.js/lit-jsx";

import { App } from "./app";
import "./index.css";

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root");
const root = createRoot(container);

root.render(<App />);
