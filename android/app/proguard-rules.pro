# R8-Regeln (WP11). Die Brücke arbeitet ohne Reflexion (eigener JSON-Leser/-Schreiber, kein kotlinx-serialization,
# kein addJavascriptInterface); deshalb sind keine Keep-Regeln für Brückenklassen nötig.

# WorkManager instanziiert Worker per Klassenname aus der Datenbank (Consumer-Regeln der Bibliothek decken das ab; hier zur Sicherheit).
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}

# OkHttp 4: optionale Plattform-Provider sind nicht an Bord (Consumer-Regeln der Bibliothek enthalten das meiste).
-dontwarn okhttp3.internal.platform.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**

# Stacktraces der Absturzberichte lesbar halten (keine Berichte an Dritte; nur für lokale Fehlersuche per adb).
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
