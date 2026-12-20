import { create } from "zustand";
import { createContext, useContext } from "react";
import { useNavigate } from "react-router-dom";
import { pathFor } from "../../../../packages/shared";
export const Context = createContext<any>(null);
export const useDesk = () => useContext(Context);
export const selection = create(() => ({
  run: "",
  symbol: "NILA",
  side: "BUY",
  product: "DELIVERY",
  list: "",
}));
export const chooseRun = (run: string) => selection.setState({ run });
export function useTrade() {
  const nav = useNavigate();
  return (symbol: string, side = "BUY", product = "DELIVERY") => {
    selection.setState({ symbol, side, product });
    nav(pathFor("Trading Terminal"));
  };
}
