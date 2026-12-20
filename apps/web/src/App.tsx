import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { Skeleton } from "./components/ui";
import { Home } from "./pages/Home";
import { Auth } from "./pages/Auth";
import { useToast } from "./services/api";
const Desk = lazy(() => import("./Desk"));
export default function App() {
  const { message, bad } = useToast();
  return (
    <>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route
          path="/app/*"
          element={
            <Suspense fallback={<Skeleton workspace />}>
              <Desk />
            </Suspense>
          }
        />
        {["login", "register", "forgot", "reset", "verify"].map((n) => (
          <Route key={n} path={"/" + n} element={<Auth key={n} />} />
        ))}
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      {message && (
        <div role="status" className={"toast " + (bad ? "down" : "up")}>
          {message}
        </div>
      )}
    </>
  );
}
