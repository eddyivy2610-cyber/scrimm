import { promoteOrCreateAdminAccount } from "../src/lib/user-store";

async function main() {
  const [emailArg, passwordArg, fullNameArg] = process.argv.slice(2);
  if (!emailArg || !passwordArg) {
    console.error(
      "Usage: npm run admin:create -- <email> <password(8+ chars)> [fullName]"
    );
    process.exit(1);
  }

  if (passwordArg.length < 8) {
    console.error("Error: Password must be at least 8 characters.");
    process.exit(1);
  }

  const { user, promoted } = await promoteOrCreateAdminAccount({
    email: emailArg,
    password: passwordArg,
    fullName: fullNameArg || "Scrimm Admin",
  });

  console.log(
    promoted
      ? `Promoted existing user ${user.email} to role="admin" (id=${user.id}).`
      : `Created admin user ${user.email} (id=${user.id}).`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
