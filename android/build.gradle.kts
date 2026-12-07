// Wurzel: nur Plugin-Versionen (Version Catalog: gradle/libs.versions.toml)
plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android) apply false
}
