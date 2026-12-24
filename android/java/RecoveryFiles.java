package org.gnode.mobile;

import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.provider.DocumentsContract;
import java.io.*;
import org.json.JSONObject;

// Android's document picker owns file access. The page never gets a path,
// a persisted grant or the bytes of an account file.
final class RecoveryFiles {
    private static final int PICK = 52;
    private static JSONObject pending;
    private static Main owner;
    private static final String MIME = "application/octet-stream";

    static void request(Context context, Main screen, JSONObject job) {
        if (!job.optString("ticket").matches("[A-Za-z0-9_-]{24}")) return;
        if (job.has("directory")) {
            new Thread(() -> {
                try {
                    Uri tree = Uri.parse(job.getString("directory"));
                    Uri folder = DocumentsContract.buildDocumentUriUsingTree(tree,
                        DocumentsContract.getTreeDocumentId(tree));
                    Uri dest = DocumentsContract.createDocument(context.getContentResolver(),
                        folder, MIME, job.getString("name"));
                    copy(context, job, dest);
                } catch (Exception e) { finish(job, false, false, null); }
            }, "gnode-snapshot").start();
            return;
        }
        if (screen == null) { finish(job, false, true, null); return; }
        screen.runOnUiThread(() -> {
            if (pending != null || screen.isDestroyed() || screen.isFinishing()) {
                finish(job, false, true, null);
                return;
            }
            pending = job;
            owner = screen;
            try {
                Intent picker;
                switch (job.getString("action")) {
                    case "open":
                        picker = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                        break;
                    case "save":
                        picker = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType(MIME)
                            .putExtra(Intent.EXTRA_TITLE, job.getString("name"));
                        break;
                    default:
                        picker = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION |
                                Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
                                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                }
                screen.startActivityForResult(picker, PICK);
            } catch (Exception e) {
                owner = null;
                pending = null;
                finish(job, false, false, null);
            }
        });
    }

    static boolean result(Main screen, int code, int result, Intent data) {
        if (code != PICK) return false;
        if (owner != screen || pending == null) return true;
        JSONObject job = pending;
        pending = null;
        owner = null;
        if (result != Activity.RESULT_OK || data == null) finish(job, false, true, null);
        else new Thread(() -> copy(screen.getApplicationContext(), job, data.getData()),
            "gnode-account").start();
        return true;
    }

    static void detach(Main screen) {
        if (screen == owner) result(screen, PICK, Activity.RESULT_CANCELED, null);
    }

    private static void copy(Context context, JSONObject job, Uri uri) {
        File file = new File(context.getFilesDir(), "recovery-" + job.optString("ticket"));
        boolean reading = "open".equals(job.optString("action"));
        try {
            if (uri == null || !"content".equals(uri.getScheme())) throw new IOException();
            ContentResolver resolver = context.getContentResolver();
            if ("folder".equals(job.getString("action"))) {
                resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION |
                    Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                finish(job, true, false, uri.toString());
                return;
            }
            try (InputStream in = reading ? resolver.openInputStream(uri) : new FileInputStream(file);
                 OutputStream out = reading ? new FileOutputStream(file) : resolver.openOutputStream(uri, "wt")) {
                byte[] buf = new byte[32768];
                int total = 0;
                for (int n; (n = in.read(buf)) != -1;) {
                    total += n;
                    if (total > 32 * 1024 * 1024) throw new IOException();
                    out.write(buf, 0, n);
                }
                out.flush();
            }
            finish(job, true, false, null);
        } catch (Exception e) {
            if (reading) file.delete();
            finish(job, false, false, null);
        }
    }

    private static void finish(JSONObject job, boolean success, boolean cancelled, String folder) {
        try {
            Engine.post(new JSONObject().put("op", "fileResult").put("ticket", job.getString("ticket"))
                .put("success", success).put("cancelled", cancelled).put("folder", folder).toString());
        } catch (Exception ignored) {}
    }
}
