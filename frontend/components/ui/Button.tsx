import React from 'react';
import Link from "next/link";
import Spinner from "@/components/ui/Spinner";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
    size?: "xs" | "sm" | "md" | "lg" | "xl" | "icon";
    isLoading?: boolean;
    leftIcon?: React.ReactNode;
    rightIcon?: React.ReactNode;
    href?: string;
}

const Button = ({
    children,
    variant = "primary",
    size = "md",
    isLoading = false,
    leftIcon,
    rightIcon,
    href,
    className = "",
    disabled,
    ...props
}: ButtonProps) => {
    const baseClasses = "inline-flex items-center justify-center font-medium rounded-xl transition-all duration-200 active:scale-95 disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background";

    const variantClasses = {
        primary: "bg-primary text-primary-foreground hover:brightness-110 shadow-md",
        secondary: "bg-card border border-border text-foreground hover:bg-card/80",
        outline: "border border-border text-foreground hover:bg-card",
        ghost: "text-muted-foreground hover:text-foreground hover:bg-card",
        danger: "bg-red-500 text-white hover:bg-red-600 shadow-md dark:bg-red-700 dark:hover:bg-red-800"
    };

    const sizeClasses = {
        xs: "px-2 py-1 text-xs",
        sm: "px-3 py-1.5 text-sm",
        md: "px-4 py-2 text-sm",
        lg: "px-6 py-3 text-base",
        xl: "px-8 py-4 text-lg",
        icon: "w-10 h-10"
    };

    const combinedClassName = `${baseClasses} ${variantClasses[variant]} ${sizeClasses[size]} ${className}`;

    const content = (
        <>
            {isLoading ? <Spinner size="sm" className="mr-2" /> : leftIcon && <span className="mr-2">{leftIcon}</span>}
            {children}
            {!isLoading && rightIcon && <span className="ml-2">{rightIcon}</span>}
        </>
    );

    if (href) {
        return (
            <Link href={href} className={combinedClassName} onClick={props.onClick as unknown as React.MouseEventHandler<HTMLAnchorElement>}>
                {content}
            </Link>
        );
    }
    return (
        <button
            className={combinedClassName}
            disabled={disabled || isLoading}
            {...props}
        >
            {content}
        </button>
    );
};

export default Button;