import { createRoot } from "react-dom/client";
import "@fontsource/source-sans-3/latin-400.css";
import "@fontsource/source-sans-3/latin-600.css";
import "@fontsource/source-sans-3/latin-700.css";
import "@fontsource/baskervville/latin-400.css";
import "./styles.css";
import { Portal } from "./publico/Portal";
import "./front-prototipo.css";

createRoot(document.getElementById("root")!).render(<Portal />);
