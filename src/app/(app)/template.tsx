/** Re-mounts on every navigation, so each page arrives with a soft fade and lift. */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return (
    <div className="animate-in duration-300 ease-out fade-in slide-in-from-bottom-1.5 motion-reduce:animate-none">
      {children}
    </div>
  );
}
