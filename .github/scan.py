"""Fail closed on high-risk paths and common credentials across reachable history."""
import re
import subprocess
from pathlib import PurePosixPath

def git(*args):
    return subprocess.check_output(["git", *args])

secret = re.compile(
    rb"-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY|AIza[\w-]{35}|"
    rb"gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[\w]{30,}|AKIA[A-Z0-9]{16}|"
    rb"(?:mongodb(?:\+srv)?|rediss?)://[^\s/:]+:[^\s/@]+@|"
    rb"(?:sk_live_|re_|rnd_)[a-zA-Z0-9_]{24,}|"
    rb"(?im:^[ \t]*(?:[A-Z_]*(?:API_KEY|PASSWORD|SECRET|TOKEN|PRIVATE_KEY))[ \t]*=[ \t]*(?!(?:crypto\.)?randomUUID\(\)|link\.split\()[^\s#]{12,})"
)
blocked = {".pdf", ".doc", ".docx", ".pem", ".key", ".bson", ".dump", ".sql",
           ".zip", ".csv", ".tar", ".gz", ".sqlite", ".p12", ".jsonl", ".xlsx"}
seen = set()
commits = git("rev-list", "--all", "HEAD").splitlines()
for commit in commits:
    if secret.search(git("cat-file", "commit", commit)):
        raise SystemExit("Review commit metadata " + commit.decode()[:10])
    for item in git("ls-tree", "-rz", commit).split(b"\0"):
        if not item:
            continue
        info, path = item.split(b"\t", 1)
        mode, kind, oid = info.split()
        p = PurePosixPath(path.decode().lower())
        if (p.suffix in blocked or (p.name.startswith(".env") and p.name != ".env.example")
                or {".aws", "uploads", "backups", ".vercel"} & set(p.parts)
                or mode not in (b"100644", b"100755")):
            raise SystemExit("Review restricted artifact " + oid.decode()[:10])
        if oid in seen:
            continue
        seen.add(oid)
        data = git("cat-file", "blob", oid)
        if (secret.search(data) or data.startswith((b"%PDF-", b"PK\x03\x04"))
                or (b"\x00" in data and p.suffix not in {".webp", ".png"})):
            raise SystemExit("Review sensitive content " + oid.decode()[:10])
print(len(commits), "commits and", len(seen), "unique files checked")
