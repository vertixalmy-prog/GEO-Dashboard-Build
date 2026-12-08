import Link from "next/link";
import { dataMode } from "@/lib/data";
import { NewClientForm } from "./NewClientForm";

export const metadata = { title: "Add a client" };

export default async function NewClientPage() {
  let allowed = false;
  if (dataMode() === "live") {
    const { isAdminUser } = await import("@/lib/live/clients");
    allowed = await isAdminUser();
  }
  return (
    <div className="max-w-3xl">
      <Link href="/" className="text-brand text-sm">
        ← All clients
      </Link>
      <h1 className="text-2xl font-semibold mt-2">Add a client</h1>
      {allowed ? (
        <>
          <p className="muted mt-1 mb-6">
            Fill in the client, who they compete with and the questions to ask the AI assistants. You can run the first pull straight after.
          </p>
          <NewClientForm />
        </>
      ) : (
        <div className="card mt-6">
          <p>
            Only a GEO admin can add clients. Ask the GEO admin to add this one, and to add you to it.
          </p>
        </div>
      )}
    </div>
  );
}
