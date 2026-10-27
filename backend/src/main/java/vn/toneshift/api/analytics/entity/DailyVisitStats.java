package vn.toneshift.api.analytics.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "daily_visit_stats")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class DailyVisitStats {

    @Id
    @Column(name = "day", nullable = false)
    private LocalDate day;

    @Column(name = "page_views", nullable = false)
    private long pageViews;

    @Column(name = "unique_visitors", nullable = false)
    private long uniqueVisitors;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
