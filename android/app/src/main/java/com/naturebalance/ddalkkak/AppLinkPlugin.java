package com.naturebalance.ddalkkak;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * 결제 흐름을 위한 웹뷰 이동 정책.
 *
 * 1) https 결제 호스트(capacitor.config 의 plugins.AppLink.paymentHosts)는 웹뷰 안에서 연다.
 *    allowNavigation 에 넣지 않는 이유: 거기 넣은 호스트는 네이티브 브리지 접근 권한까지 받는다.
 *    목록에 없는 외부 사이트는 Capacitor 기본 동작대로 시스템 브라우저에서 열린다.
 * 2) 카드사·간편결제 앱 스킴(intent://, kakaotalk://, ispmobile:// 등)은 해당 앱으로 넘긴다.
 *    앱이 없으면 Play 스토어 설치 화면을 연다. 단, 지금 웹뷰에 떠 있는 페이지가 우리 사이트나
 *    결제 호스트일 때만 허용한다 — 그 밖의 페이지가 임의의 앱을 실행시키지 못하게 한다.
 */
@CapacitorPlugin(name = "AppLink")
public class AppLinkPlugin extends Plugin {

    private static final Set<String> WEB_SCHEMES = new HashSet<>(
        Arrays.asList("http", "https", "about", "blob", "data", "javascript", "file")
    );

    /** 다른 앱의 내부 데이터를 가리킬 수 있어 웹 페이지가 열게 두지 않는 스킴 */
    private static final Set<String> BLOCKED_SCHEMES = new HashSet<>(
        Arrays.asList("content", "android.resource", "jar", "android-app")
    );

    private String[] paymentHosts = new String[0];

    @Override
    public void load() {
        String[] hosts = getConfig().getArray("paymentHosts");
        if (hosts != null) paymentHosts = hosts;
    }

    static boolean hostMatches(String host, String[] suffixes) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        for (String suffix : suffixes) {
            if (suffix == null || suffix.isEmpty()) continue;
            String s = suffix.toLowerCase(Locale.ROOT);
            if (h.equals(s) || h.endsWith("." + s)) return true;
        }
        return false;
    }

    private boolean isAppHost(String host) {
        String appHost = Uri.parse(getBridge().getAppUrl()).getHost();
        return host != null && host.equalsIgnoreCase(appHost);
    }

    /** 지금 웹뷰에 떠 있는 페이지가 우리 사이트 또는 결제 호스트인가 */
    private boolean isCurrentPageTrusted() {
        String current = getBridge().getWebView().getUrl();
        if (current == null) return false;
        Uri uri = Uri.parse(current);
        if (!"https".equalsIgnoreCase(uri.getScheme()) && !isAppHost(uri.getHost())) return false;
        return isAppHost(uri.getHost()) || hostMatches(uri.getHost(), paymentHosts);
    }

    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        String scheme = url.getScheme();
        if (scheme == null) return null;
        scheme = scheme.toLowerCase(Locale.ROOT);

        if ("https".equals(scheme) && !isAppHost(url.getHost()) && hostMatches(url.getHost(), paymentHosts)) {
            return false; // 웹뷰 안에서 연다
        }
        if (WEB_SCHEMES.contains(scheme)) {
            return null; // Capacitor 기본 정책에 맡김 (우리 사이트는 웹뷰, 그 밖은 시스템 브라우저)
        }

        if (BLOCKED_SCHEMES.contains(scheme) || !isCurrentPageTrusted()) {
            return true; // 열지 않는다
        }

        Intent intent;
        try {
            intent = "intent".equals(scheme)
                ? Intent.parseUri(url.toString(), Intent.URI_INTENT_SCHEME)
                : new Intent(Intent.ACTION_VIEW, url);
        } catch (URISyntaxException e) {
            return true;
        }
        String target = intent.getScheme();
        if (target != null && BLOCKED_SCHEMES.contains(target.toLowerCase(Locale.ROOT))) {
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
            Uri fallbackUri = fallback != null ? Uri.parse(fallback) : null;
            if (
                fallbackUri != null &&
                "https".equalsIgnoreCase(fallbackUri.getScheme()) &&
                (isAppHost(fallbackUri.getHost()) || hostMatches(fallbackUri.getHost(), paymentHosts))
            ) {
                // loadUrl 은 이동 정책을 거치지 않으므로 여기서 같은 기준으로 확인한다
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
