import { useCallback } from "react";
import { toast } from "sonner";
import { isAppError, getUserMessage } from "@/lib/errors";

interface ErrorHandlerOptions {
  context?: string;
  showToast?: boolean;
  title?: string;
}

export function useErrorHandler() {
  const handleError = useCallback(
    (error: unknown, options: ErrorHandlerOptions = {}) => {
      const { context, showToast = true, title = "Error" } = options;
      const userMessage = getUserMessage(error);

      const logPrefix = context ? `[${context}]` : "[Error]";
      console.error(logPrefix, error);

      if (isAppError(error)) {
        console.error(`${logPrefix} Code: ${error.code}`);
      }

      if (showToast) {
        toast.error(title, { description: userMessage });
      }

      return userMessage;
    },
    []
  );

  const withErrorHandling = useCallback(
    <T extends (...args: unknown[]) => Promise<unknown>>(
      fn: T,
      options: ErrorHandlerOptions = {}
    ) => {
      return async (...args: Parameters<T>): Promise<ReturnType<T> | undefined> => {
        try {
          return await fn(...args) as ReturnType<T>;
        } catch (error) {
          handleError(error, options);
          return undefined;
        }
      };
    },
    [handleError]
  );

  return {
    handleError,
    withErrorHandling,
  };
}
