package com.rental.maintenance.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "maintenance_requests")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class MaintenanceRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "ticket_code", length = 50)
    private String ticketCode;

    @Column(nullable = false)
    private Long roomId;

    private Long tenantId;

    @Builder.Default
    @Column(nullable = false, columnDefinition = "boolean default false")
    private Boolean blocksRental = false;

    @Column(length = 50)
    @Builder.Default
    private String category = "OTHER";

    @Column(nullable = false, length = 150)
    private String title;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String description;

    @Column(columnDefinition = "LONGTEXT")
    private String imageUrl;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private MaintenancePriority priority;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private MaintenanceStatus status;

    @Column(precision = 12, scale = 2)
    private BigDecimal cost;

    @Column(length = 100)
    private String assignedTo;

    @Column(length = 255)
    private String note;

    @Column(nullable = false)
    private LocalDateTime requestedDate;

    private LocalDateTime resolvedAt;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    protected void onCreate() {
        this.createdAt = LocalDateTime.now();
        this.updatedAt = LocalDateTime.now();
        if (this.requestedDate == null) {
            this.requestedDate = LocalDateTime.now();
        }
        if (this.ticketCode == null) {
            this.ticketCode = "SC-" + System.currentTimeMillis();
        }
        if (this.category == null) {
            this.category = "OTHER";
        }
        if (this.priority == null) {
            this.priority = MaintenancePriority.MEDIUM;
        }
        if (this.status == null) {
            this.status = MaintenanceStatus.PENDING;
        }
        if (this.blocksRental == null) {
            this.blocksRental = false;
        }
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = LocalDateTime.now();
    }
}
