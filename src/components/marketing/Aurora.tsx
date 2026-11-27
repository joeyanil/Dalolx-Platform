/** Three slow, blurred colour fields (ember, sulfur, malachite) for behind a section's content. Decorative; CSS only. */
export function Aurora() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="aurora-blob aurora-a left-1/2 top-[-30%] h-[90%] w-[80%] -translate-x-1/2" />
      <div className="aurora-blob aurora-b left-[2%] top-[10%] h-[70%] w-[45%]" />
      <div className="aurora-blob aurora-c right-[2%] top-[20%] h-[60%] w-[40%]" />
    </div>
  );
}
