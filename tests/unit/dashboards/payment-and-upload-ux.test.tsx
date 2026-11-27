import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const refresh = vi.fn();
const toastShow = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/foundations/Toast", () => ({ useToast: () => ({ show: toastShow }) }));

import { PaymentVerifyActions } from "@/components/dashboard/PaymentVerifyActions";
import { FileField } from "@/components/forms/FileField";

const fetchMock = vi.fn();
beforeEach(() => { vi.stubGlobal("fetch", fetchMock); fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); fetchMock.mockReset(); refresh.mockReset(); toastShow.mockReset(); });

const summary = [
  { label: "Client", value: "Acme" },
  { label: "Amount recorded", value: "$500.00" },
  { label: "Amount on proof", value: "$50.00", warn: true },
  { label: "Reference", value: "TX123" },
];

describe("PaymentVerifyActions — two-step verify (09 §3)", () => {
  it("a single tap can NEVER verify: the first button only opens the confirm step", async () => {
    render(<PaymentVerifyActions paymentId="pay-1" summary={summary} />);
    await userEvent.click(screen.getByRole("button", { name: /review & verify/i }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: /confirm payment verification/i })).toBeInTheDocument();
  });
  it("there is no one-tap 'Verify' button in the initial state", () => {
    render(<PaymentVerifyActions paymentId="pay-1" summary={summary} />);
    expect(screen.queryByRole("button", { name: /^verify$/i })).toBeNull();
  });
  it("shows the proof details for review, and flags a claimed-vs-recorded amount mismatch", async () => {
    render(<PaymentVerifyActions paymentId="pay-1" summary={summary} />);
    await userEvent.click(screen.getByRole("button", { name: /review & verify/i }));
    const group = screen.getByRole("group");
    expect(within(group).getByText("Acme")).toBeInTheDocument();
    expect(within(group).getByText("TX123")).toBeInTheDocument();
    expect(within(group).getByText("$50.00").className).toContain("text-dash-crit");
    expect(within(group).getByText("$500.00").className).not.toContain("text-dash-crit");
  });
  it("Cancel backs out without any request", async () => {
    render(<PaymentVerifyActions paymentId="pay-1" summary={summary} />);
    await userEvent.click(screen.getByRole("button", { name: /review & verify/i }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /review & verify/i })).toBeInTheDocument();
  });
  it("only 'Confirm verify' POSTs to the verify endpoint, then refreshes", async () => {
    render(<PaymentVerifyActions paymentId="pay-1" summary={summary} />);
    await userEvent.click(screen.getByRole("button", { name: /review & verify/i }));
    await userEvent.click(screen.getByRole("button", { name: "Confirm verify" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith("/api/payments/pay-1/verify", { method: "POST" });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(toastShow).toHaveBeenCalledWith("Payment verified", "success");
  });
  it("a server error is shown and the confirm step stays open for retry (no silent success)", async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: "already verified" }) });
    render(<PaymentVerifyActions paymentId="pay-1" summary={summary} />);
    await userEvent.click(screen.getByRole("button", { name: /review & verify/i }));
    await userEvent.click(screen.getByRole("button", { name: "Confirm verify" }));
    await waitFor(() => expect(toastShow).toHaveBeenCalledWith("already verified", "error"));
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: /confirm payment verification/i })).toBeInTheDocument();
  });
  it("still works without a summary and warns nothing is attached only when told to", async () => {
    render(<PaymentVerifyActions paymentId="pay-2" />);
    await userEvent.click(screen.getByRole("button", { name: /review & verify/i }));
    expect(screen.getByRole("button", { name: "Confirm verify" })).toBeInTheDocument();
  });
  it("reject flow is unchanged: needs a reason before Confirm is enabled", async () => {
    render(<PaymentVerifyActions paymentId="pay-1" summary={summary} />);
    await userEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
    await userEvent.type(screen.getByPlaceholderText(/reason/i), "wrong amount");
    expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled();
  });
});

describe("FileField — camera capture (09 §4)", () => {
  const base = { label: "Screenshot", accept: "image/png,application/pdf", selectedFileName: null, uploading: false, onSelect: () => {}, onClear: () => {} };
  it("default: only the normal chooser, no camera input (unchanged for every other form)", () => {
    render(<FileField {...base} />);
    expect(screen.queryByRole("button", { name: /take photo/i })).toBeNull();
    expect(screen.queryByTestId("camera-input")).toBeNull();
  });
  it("allowCamera: offers BOTH Take photo and Choose file, so the gallery is never hidden", () => {
    render(<FileField {...base} allowCamera />);
    expect(screen.getByRole("button", { name: /take photo/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /choose file/i })).toBeInTheDocument();
  });
  it("the camera input requests the rear camera and images only; the chooser keeps its own accept list", () => {
    const { container } = render(<FileField {...base} allowCamera />);
    const camera = screen.getByTestId("camera-input");
    expect(camera).toHaveAttribute("capture", "environment");
    expect(camera).toHaveAttribute("accept", "image/*");
    const chooser = container.querySelector('input[type="file"]:not([capture])')!;
    expect(chooser).not.toHaveAttribute("capture");
    expect(chooser).toHaveAttribute("accept", base.accept);
  });
  it("a photo taken with the camera flows through onSelect like any other file", async () => {
    const onSelect = vi.fn();
    render(<FileField {...base} onSelect={onSelect} allowCamera />);
    const file = new File(["x"], "receipt.jpg", { type: "image/jpeg" });
    await userEvent.upload(screen.getByTestId("camera-input"), file);
    expect(onSelect).toHaveBeenCalledWith(file);
  });
});
