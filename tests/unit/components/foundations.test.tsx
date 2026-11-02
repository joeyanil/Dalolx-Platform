import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button } from "@/components/foundations/Button";
import { Input } from "@/components/foundations/Input";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { ToastProvider, useToast } from "@/components/foundations/Toast";

afterEach(() => cleanup());

describe("Button", () => {
  it("renders and responds to click", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("is disabled and non-interactive while loading (motion addendum §15)", async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Save</Button>);
    const btn = screen.getByRole("button");
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
  });
});

describe("Input", () => {
  it("associates the label and shows a field-level error with role=alert", () => {
    render(<Input name="email" label="Email" error="Required" />);
    const input = screen.getByLabelText("Email");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Required");
  });
});

describe("StatusBadge", () => {
  it("renders exactly the label it's given — never invents a state (motion addendum §49)", () => {
    render(<StatusBadge label="deposit_pending" tone="warning" />);
    expect(screen.getByText("deposit_pending")).toBeInTheDocument();
  });
});

describe("EmptyState", () => {
  it("renders title, description, and an action", () => {
    render(<EmptyState title="No projects yet" description="Submit your first request." action={<button>New project</button>} />);
    expect(screen.getByText("No projects yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New project" })).toBeInTheDocument();
  });
});

function ToastTrigger() {
  const { show } = useToast();
  return <button onClick={() => show("Payment verified", "success")}>trigger</button>;
}

describe("ToastProvider", () => {
  it("shows a toast with an aria-live region when triggered", async () => {
    render(<ToastProvider><ToastTrigger /></ToastProvider>);
    fireEvent.click(screen.getByText("trigger"));
    expect(await screen.findByText("Payment verified")).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });
});
