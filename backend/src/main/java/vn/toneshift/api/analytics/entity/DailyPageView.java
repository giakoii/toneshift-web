package vn.toneshift.api.analytics.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "daily_page_views")
@IdClass(DailyPageViewId.class)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class DailyPageView {

    @Id
    @Column(name = "day", nullable = false)
    private LocalDate day;

    @Id
    @Column(name = "path", nullable = false, length = 200)
    private String path;

    @Column(name = "page_views", nullable = false)
    private long pageViews;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
