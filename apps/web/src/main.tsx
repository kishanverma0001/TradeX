import "./styles/index.css";
import "./styles/desk.css";
import "./styles/markets.css";
import "./styles/access.css";
import { Component, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { cache } from "./services/api";
import App from "./App";
class Recovery extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="auth">
        <div className="panel stack" role="alert">
          <h2>TradeX couldn’t display this page</h2>
          <p>
            Reload to reconnect. Check your order history before resubmitting an
            order.
          </p>
          <button className="btn primary" onClick={() => location.reload()}>
            Reload page
          </button>
          <a href="/">Return home</a>
        </div>
      </main>
    );
  }
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={cache}>
    <BrowserRouter>
      <Recovery>
        <App />
      </Recovery>
    </BrowserRouter>
  </QueryClientProvider>,
);
