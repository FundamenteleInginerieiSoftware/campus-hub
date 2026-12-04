package com.campus.catalog.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.util.Locale;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "lab_rooms")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class LabRoom {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 20)
    private String code;

    @Column(nullable = false, length = 100)
    private String name;

    @Column(length = 100)
    private String building;

    // Optimistic locking so two admins editing the same lab room cannot silently overwrite each other (#468).
    @Version
    private Long version;

    public LabRoom(String code, String name, String building) {
        this.code = code.trim().toUpperCase(Locale.ROOT);
        this.name = name.trim();
        this.building = building;
    }

    public void update(String code, String name, String building) {
        this.code = code.trim().toUpperCase(Locale.ROOT);
        this.name = name.trim();
        this.building = building;
    }
}
