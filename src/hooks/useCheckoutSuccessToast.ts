import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

export function useCheckoutSuccessToast() {
  const [searchParams, setSearchParams] = useSearchParams();
  const isCheckoutSuccess = searchParams.get("checkout") === "success";

  useEffect(() => {
    if (!isCheckoutSuccess) {
      return;
    }
    toast.success("Payment received. Thanks for hosting!", {
      id: "checkout-success",
      description: "Your images show up here within a few seconds.",
    });
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("checkout");
        return next;
      },
      { replace: true },
    );
  }, [isCheckoutSuccess, setSearchParams]);
}
