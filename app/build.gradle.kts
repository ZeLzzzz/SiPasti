import java.util.Properties
import org.gradle.api.GradleException
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

// local.properties tidak ikut ke git. Tanpa file atau kuncinya, build debug tetap jalan.
val localProperties = Properties().apply {
    val file = rootProject.file("local.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}

fun localValue(name: String, default: String): String =
    localProperties.getProperty(name, default).trim().trim('"')

val liveUrl = "https://sipasti-api.zelzz.dev"
val sipastiApiKey = localValue("SIPASTI_API_KEY", "")
val releaseStoreFilePath = localValue("RELEASE_STORE_FILE", "")
val releaseStorePassword = localValue("RELEASE_STORE_PASSWORD", "")
val releaseKeyAlias = localValue("RELEASE_KEY_ALIAS", "")
val releaseKeyPassword = localValue("RELEASE_KEY_PASSWORD", "")
val releaseStoreFile = if (releaseStoreFilePath.isNotEmpty()) rootProject.file(releaseStoreFilePath) else null
val hasReleaseSigning = releaseStoreFile != null &&
    releaseStorePassword.isNotEmpty() &&
    releaseKeyAlias.isNotEmpty() &&
    releaseKeyPassword.isNotEmpty()

android {
    namespace = "com.satriabajaringan.sipasti"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.satriabajaringan.sipasti"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        buildConfigField("String", "SIPASTI_API_KEY", "\"$sipastiApiKey\"")
        buildConfigField("String", "SIPASTI_BASE_URL", "\"$liveUrl\"")
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = releaseStoreFile
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        debug {
            // Hanya untuk tes emulator dengan server tiruan (tools/emulator).
            buildConfigField("String", "SIPASTI_BASE_URL", "\"${localValue("SIPASTI_BASE_URL", liveUrl)}\"")
        }
        release {
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

val verifyReleaseConfig = tasks.register("verifyReleaseConfig") {
    val missing = buildList {
        if (sipastiApiKey.isEmpty()) add("SIPASTI_API_KEY")
        if (releaseStoreFilePath.isEmpty()) add("RELEASE_STORE_FILE")
        if (releaseStorePassword.isEmpty()) add("RELEASE_STORE_PASSWORD")
        if (releaseKeyAlias.isEmpty()) add("RELEASE_KEY_ALIAS")
        if (releaseKeyPassword.isEmpty()) add("RELEASE_KEY_PASSWORD")
    }
    val keystoreExists = releaseStoreFile?.isFile == true
    doLast {
        if (missing.isNotEmpty()) {
            throw GradleException(
                "Build release butuh ${missing.joinToString(", ")} diisi di local.properties."
            )
        }
        if (!keystoreExists) {
            throw GradleException(
                "File keystore RELEASE_STORE_FILE di local.properties tidak ditemukan."
            )
        }
    }
}

tasks.matching {
    it.name == "preReleaseBuild" ||
        it.name == "validateSigningRelease" ||
        it.name == "assembleRelease"
}.configureEach {
    dependsOn(verifyReleaseConfig)
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.ui)
    implementation(libs.androidx.ui.graphics)
    implementation(libs.androidx.ui.tooling.preview)
    implementation(libs.androidx.material3)
    implementation(libs.okhttp)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.coil.compose)
    debugImplementation(libs.androidx.ui.tooling)

    testImplementation(libs.junit)
    testImplementation(libs.okhttp.mockwebserver)
}
