package com.naturebalance.ddalkkak;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * 결제 중 카드사·간편결제 앱 스킴(intent://, kakaotalk://, ispmobile:// 등)을
 * 웹뷰가 아니라 해당 앱으로 넘긴다. 앱이 없으면 Play 스토어 설치 화면을 연다.
 * capacitor.config 의 allowNavigation 이 '*' 라서, 이 처리가 없으면
 * 웹뷰가 스킴을 직접 열려다 ERR_UNKNOWN_URL_SCHEME 으로 실패한다.
 */
@CapacitorPlugin(name = "AppLink")
public class AppLinkPlugin extends Plugin {

    private static final Set<String> WEB_SCHEMES = new HashSet<>(
        Arrays.asList("http", "https", "about", "blob", "data", "javascript", "file")
    );

    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        String scheme = url.getScheme();
        if (scheme == null || WEB_SCHEMES.contains(scheme.toLowerCase())) {
            return null; // Capacitor 기본 정책에 맡김
        }

        Intent intent;
        try {
            intent = "intent".equalsIgnoreCase(scheme)
                ? Intent.parseUri(url.toString(), Intent.URI_INTENT_SCHEME)
                : new Intent(Intent.ACTION_VIEW, url);
        } catch (URISyntaxException e) {
            return true;
        }
        // 웹 페이지가 만든 인텐트이므로 다른 앱의 비공개 컴포넌트를 직접 지정하지 못하게 한다
        intent.addCategory(Intent.CATEGORY_BROWSABLE);
        intent.setComponent(null);
        intent.setSelector(null);

        try {
            getContext().startActivity(intent);
        } catch (ActivityNotFoundException e) {
            String fallback = intent.getStringExtra("browser_fallback_url");
            String pkg = intent.getPackage();
            if (fallback != null && (fallback.startsWith("https://") || fallback.startsWith("http://"))) {
                getBridge().getWebView().loadUrl(fallback);
            } else if (pkg != null) {
                try {
                    getContext().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg)));
                } catch (ActivityNotFoundException ignored) {
                    // 스토어 앱도 없는 기기 — 할 수 있는 일이 없다
                }
            }
        }
        return true;
    }
}
