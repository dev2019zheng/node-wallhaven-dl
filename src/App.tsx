import { HashRouter } from "react-router-dom";

import { AppShell } from "@/components/app-shell";

export default function App() {
  return (
    <HashRouter>
      <AppShell />
    </HashRouter>
  );
}
