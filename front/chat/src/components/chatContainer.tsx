import '../styles/theme.css'
import '../index.css'
export default function ChatContainer() {
  return (
    <div className="min-h-screen mint-500 text-foreground">
      <div className="border border-border bg-primary dark:bg-black/40 backdrop-blur-lg rounded-2xl p-4">
        
        <h1 className="text-primary text-xl font-semibold">
          Chat Plugin
        </h1>

        <p className="text-muted mt-2">
          Welcome to your themed chat UI
        </p>

        <button className="mt-4 bg-primary hover:bg-accent text-white px-4 py-2 rounded-lg transition">
          Send
        </button>

        <button className="mt-2 bg-destructive text-white px-4 py-2 rounded-lg">
          Delete
        </button>

<div className="bg-[rgb(var(--color-primary))] p-4">
  DIRECT COLOR
</div>
      </div>
    </div>
  );
}