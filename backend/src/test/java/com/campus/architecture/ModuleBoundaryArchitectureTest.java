package com.campus.architecture;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Architecture tests enforcing modular monolith boundaries across packages under {@code com.campus}.
 *
 * <p>Rules defined in AGENTS.md §5:
 * <ul>
 *   <li><b>Rule 1:</b> Only {@code api} packages may be imported across modules. Internal packages ({@code domain},
 *       {@code service}, {@code repository}, {@code web}) are strictly encapsulated inside each module.</li>
 *   <li><b>Rule 2:</b> {@code catalog} is the foundational inventory module and must not depend on
 *       {@code reservation}, {@code incident}, {@code reassignment}, {@code user}, {@code storage}, or {@code notification}.</li>
 *   <li><b>Rule 2b:</b> Shared infrastructure packages ({@code common}, {@code storage}, {@code notification})
 *       must remain decoupled from domain feature modules ({@code catalog}, {@code reservation}, {@code incident}, {@code reassignment}).</li>
 *   <li><b>Rule 3:</b> {@code reservation} must not depend on {@code incident} or {@code reassignment}.</li>
 *   <li><b>Rule 4:</b> {@code incident} publishes domain events and must not depend on {@code reassignment}.</li>
 *   <li><b>Rule 5:</b> Directed acyclic dependency graph between top-level modules (no circular dependencies).</li>
 * </ul>
 */
@AnalyzeClasses(packages = "com.campus", importOptions = ImportOption.DoNotIncludeTests.class)
class ModuleBoundaryArchitectureTest {

    private static final String[] FEATURE_MODULES = {
        "catalog", "incident", "notification", "project", "reassignment", "reservation", "storage", "user"
    };

    // Rule 1: Cross-module communication must go through public api facades or events.
    // No module may access internal domain, service, repository, or web packages of another module.
    @ArchTest
    static void only_api_packages_are_accessible_across_modules(JavaClasses classes) {
        for (String sourceModule : FEATURE_MODULES) {
            for (String targetModule : FEATURE_MODULES) {
                if (!sourceModule.equals(targetModule)) {
                    noClasses()
                            .that()
                            .resideInAPackage("com.campus." + sourceModule + "..")
                            .should()
                            .dependOnClassesThat()
                            .resideInAnyPackage(
                                    "com.campus." + targetModule + ".domain..",
                                    "com.campus." + targetModule + ".service..",
                                    "com.campus." + targetModule + ".repository..",
                                    "com.campus." + targetModule + ".web..",
                                    "com.campus." + targetModule + ".admin..")
                            .because(String.format(
                                    "Module '%s' must not access internal packages of module '%s'; use '%s.api' instead",
                                    sourceModule, targetModule, targetModule))
                            .allowEmptyShould(false)
                            .check(classes);
                }
            }
        }
    }

    // Rule 2: Catalog is the core asset foundation. It must not depend on other feature modules.
    @ArchTest
    static final ArchRule catalog_does_not_depend_on_other_feature_modules = noClasses()
            .that()
            .resideInAPackage("com.campus.catalog..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage(
                    "com.campus.reservation..",
                    "com.campus.incident..",
                    "com.campus.reassignment..",
                    "com.campus.user..",
                    "com.campus.storage..",
                    "com.campus.notification..")
            .because(
                    "Catalog is the foundational inventory module and must not know about bookings, incidents, reassignment, users, storage or notifications");

    // Rule 2b: Shared infrastructure modules (common, storage, notification) must not depend on domain feature modules.
    @ArchTest
    static final ArchRule shared_modules_do_not_depend_on_feature_modules = noClasses()
            .that()
            .resideInAnyPackage("com.campus.common..", "com.campus.storage..", "com.campus.notification..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage(
                    "com.campus.catalog..",
                    "com.campus.reservation..",
                    "com.campus.incident..",
                    "com.campus.reassignment..")
            .because(
                    "Shared infrastructure packages (common, storage, notification) must remain decoupled from domain feature modules");

    // Rule 3: Reservation manages bookings independently. It must not depend on incidents or reassignment.
    @ArchTest
    static final ArchRule reservation_does_not_depend_on_incident_or_reassignment = noClasses()
            .that()
            .resideInAPackage("com.campus.reservation..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage("com.campus.incident..", "com.campus.reassignment..")
            .because("Reservations must not depend on incident reports or the auto-reassignment engine");

    // Rule 4: Incident reporting publishes AssetDamagedEvent; the reassignment engine listens independently.
    @ArchTest
    static final ArchRule incident_does_not_depend_on_reassignment = noClasses()
            .that()
            .resideInAPackage("com.campus.incident..")
            .should()
            .dependOnClassesThat()
            .resideInAPackage("com.campus.reassignment..")
            .because(
                    "Incident reporting publishes AssetDamagedEvent; the auto-reassignment engine listens independently");

    // Rule 5: Directed acyclic dependency graph between top-level modules.
    @ArchTest
    static final ArchRule no_cycles_between_modules = slices().matching("com.campus.(*)..")
            .should()
            .beFreeOfCycles()
            .because("The modular monolith must maintain a clean acyclic dependency structure");

    // Rule 6: Project assistant is a leaf module (nothing depends on it; AGENTS.md §5).
    @ArchTest
    static final ArchRule nothing_depends_on_project = noClasses()
            .that()
            .resideInAnyPackage(
                    "com.campus.catalog..",
                    "com.campus.reservation..",
                    "com.campus.incident..",
                    "com.campus.reassignment..",
                    "com.campus.user..",
                    "com.campus.storage..",
                    "com.campus.notification..",
                    "com.campus.common..",
                    "com.campus.config..",
                    "com.campus.messaging..")
            .should()
            .dependOnClassesThat()
            .resideInAPackage("com.campus.project..")
            .because("Project assistant is a leaf module (AGENTS.md §5); no module may depend on it");
}
