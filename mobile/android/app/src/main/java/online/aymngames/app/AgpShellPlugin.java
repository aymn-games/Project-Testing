package online.aymngames.app;

import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;

/** يقرر لكل رابط: يكمل، يتحوّل لشاشة التطبيق، أو ينمنع. */
@CapacitorPlugin(name = "AgpShell")
public class AgpShellPlugin extends Plugin {

    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        if (AgpRules.isBlocked(url)) {
            ((MainActivity) getActivity()).showBlocked();
            return true;
        }
        String target = AgpRules.homeRedirect(url);
        if (target != null) {
            getBridge().getWebView().post(() -> getBridge().getWebView().loadUrl(target));
            return true;
        }
        return null;
    }
}
