import { describeTelemetry } from "./utils/normalize.js";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { EventType } from "./types/index.js";
import { reportFrameworkError } from "./core/framework-error.js";

export interface ReactErrorBoundaryProps {
  readonly children?: ReactNode;

  readonly fallback?:
    ReactNode | ((error: Error, errorInfo?: ErrorInfo) => ReactNode);
}

interface ReactErrorBoundaryState {
  readonly error?: Error;
  readonly errorInfo?: ErrorInfo;
}

function asError(value: unknown): Error {
  return value instanceof Error ? value : new Error(describeTelemetry(value));
}

export class ReactErrorBoundary extends Component<
  ReactErrorBoundaryProps,
  ReactErrorBoundaryState
> {
  static displayName = "ReactErrorBoundary";

  override state: ReactErrorBoundaryState = {};

  static getDerivedStateFromError(error: unknown): ReactErrorBoundaryState {
    return { error: asError(error) };
  }

  override componentDidCatch(value: unknown, errorInfo: ErrorInfo): void {
    const error = asError(value);
    this.setState({ error, errorInfo });
    reportFrameworkError({
      type: EventType.React,
      error,
      context: errorInfo,
    });
  }

  override render(): ReactNode {
    const { error, errorInfo } = this.state;
    if (error) {
      const { fallback } = this.props;
      if (typeof fallback === "function") {
        return fallback(error, errorInfo);
      }
      return fallback ?? null;
    }
    return this.props.children ?? null;
  }
}
