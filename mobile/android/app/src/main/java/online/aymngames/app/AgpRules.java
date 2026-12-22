package online.aymngames.app;

import android.net.Uri;
import java.util.Arrays;
import java.util.List;

/** قواعد التنقل داخل التطبيق. نفس القواعد بالآيباد/الآيفون: AgpViewController.swift. أي تعديل هنا ينعمل هناك. */
final class AgpRules {

    static final String HOME = "https://aymngames.online/app.html";
    private static final List<String> SITE_HOSTS = Arrays.asList("aymngames.online", "www.aymngames.online");
    // صفحات الموقع اللي تستبدلها شاشة التطبيق (الألعاب كلها ترجع لـgames.html عند الخروج)
    private static final List<String> HOME_PATHS = Arrays.asList("", "/", "/index.html", "/games.html");
    // الشراء مخفي بالتطبيق (سياسة المتاجر) ويبقى بالموقع
    private static final List<String> BLOCKED_PATHS = Arrays.asList("/store.html", "/pricing.html", "/frames.html", "/redeem.html");
    private static final List<String> BLOCKED_HOSTS = Arrays.asList("aymn.store", "salla.sa", "creators.sa", "moyasar.com", "paylink.sa");

    private AgpRules() {}

    private static String path(Uri url) {
        return url.getPath() == null ? "" : url.getPath();
    }

    static boolean isSite(Uri url) {
        return url != null && SITE_HOSTS.contains(url.getHost());
    }

    static boolean isHome(Uri url) {
        return isSite(url) && path(url).equals("/app.html");
    }

    static boolean isGame(Uri url) {
        return isSite(url) && (path(url).startsWith("/games/") || path(url).startsWith("/discord-games/"));
    }

    static boolean isBlocked(Uri url) {
        String host = url.getHost() == null ? "" : url.getHost();
        for (String h : BLOCKED_HOSTS) {
            if (host.equals(h) || host.endsWith("." + h)) return true;
        }
        return isSite(url) && BLOCKED_PATHS.contains(path(url));
    }

    /** رابط شاشة التطبيق البديلة، مع نفس الـquery (مثل ?locked=login من حارس الألعاب). null = ما يتحوّل. */
    static String homeRedirect(Uri url) {
        if (!isSite(url) || !HOME_PATHS.contains(path(url))) return null;
        String query = url.getEncodedQuery();
        return query == null || query.isEmpty() ? HOME : HOME + "?" + query;
    }
}
