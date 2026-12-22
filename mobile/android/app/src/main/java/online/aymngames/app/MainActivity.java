package online.aymngames.app;

import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AlertDialog;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    // آخر صفحة قبل ما النظام يقفل محرك الويب (الذاكرة امتلت) — نرجع لها بعد إعادة بناء الشاشة
    private static String urlToRestore;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AgpShellPlugin.class);
        super.onCreate(savedInstanceState);
        if (bridge == null) return;

        bridge.addWebViewListener(
            new WebViewListener() {
                @Override
                public void onPageStarted(WebView webView) {
                    pageChanged(webView);
                }

                @Override
                public void onPageLoaded(WebView webView) {
                    pageChanged(webView);
                }

                @Override
                public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                    urlToRestore = webView.getUrl();
                    recreate();
                    return true;
                }
            }
        );

        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    goBack();
                }
            }
        );

        if (urlToRestore != null) {
            bridge.getWebView().loadUrl(urlToRestore);
            urlToRestore = null;
        }
    }

    private Uri currentUrl() {
        String url = bridge.getWebView().getUrl();
        return url == null ? Uri.EMPTY : Uri.parse(url);
    }

    /** داخل اللعبة: ملء الشاشة والشاشة ما تنطفي. */
    private void pageChanged(WebView webView) {
        boolean inGame = AgpRules.isGame(currentUrl());
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), webView);
        if (inGame) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            bars.hide(WindowInsetsCompat.Type.systemBars());
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            bars.show(WindowInsetsCompat.Type.systemBars());
        }
    }

    private void goBack() {
        Uri url = currentUrl();
        if (AgpRules.isGame(url)) {
            new AlertDialog.Builder(this)
                .setTitle("تطلع من اللعبة؟")
                .setMessage("لو فيه مباراة شغالة بتنتهي.")
                .setPositiveButton("اطلع", (d, w) -> bridge.getWebView().loadUrl(AgpRules.HOME))
                .setNegativeButton("كمّل اللعب", null)
                .show();
        } else if (AgpRules.isHome(url) || !"https".equals(url.getScheme()) || "localhost".equals(url.getHost())) {
            moveTaskToBack(true);
        } else {
            bridge.getWebView().loadUrl(AgpRules.HOME);
        }
    }

    void showBlocked() {
        new AlertDialog.Builder(this).setMessage("هذي الصفحة مو متوفرة بالتطبيق.").setPositiveButton("تمام", null).show();
    }
}
