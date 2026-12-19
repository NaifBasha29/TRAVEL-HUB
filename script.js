// Global state
let currentUser = null;
let isLoggedIn = false;
let currentPage = 'home';
let isSignUp = false;

// DOM elements
const authModal = document.getElementById('authModal');
const authBtn = document.getElementById('authBtn');
const authForm = document.getElementById('authForm');
const authTitle = document.getElementById('authTitle');
const authSubmit = document.getElementById('authSubmit');
const authSwitchText = document.getElementById('authSwitchText');
const authSwitchLink = document.getElementById('authSwitchLink');
const closeModal = document.querySelector('.close');

// Initialize app
document.addEventListener('DOMContentLoaded', function() {
    initializeNavigation();
    initializeAuth();
    initializePlanner();
    updateUI();
});

// Navigation functionality
function initializeNavigation() {
    const navLinks = document.querySelectorAll('.nav-link');
    
    navLinks.forEach(link => {
        link.addEventListener('click', function(e) {
            e.preventDefault();
            const page = this.getAttribute('data-page');
            showPage(page);
        });
    });
}

function showPage(pageName) {
    // Hide all pages
    const pages = document.querySelectorAll('.page');
    pages.forEach(page => {
        page.classList.remove('active');
    });
    
    // Show selected page
    const targetPage = document.getElementById(pageName + 'Page');
    if (targetPage) {
        targetPage.classList.add('active');
        currentPage = pageName;
    }
    
    // Update navigation
    const navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach(link => {
        link.classList.remove('active');
        if (link.getAttribute('data-page') === pageName) {
            link.classList.add('active');
        }
    });
    
    // Update URL hash
    window.location.hash = pageName;
}

// Authentication functionality
function initializeAuth() {
    authBtn.addEventListener('click', openAuthModal);
    closeModal.addEventListener('click', closeAuthModal);
    authForm.addEventListener('submit', handleAuth);
    authSwitchLink.addEventListener('click', toggleAuthMode);
    
    // Close modal when clicking outside
    window.addEventListener('click', function(e) {
        if (e.target === authModal) {
            closeAuthModal();
        }
    });
}

function openAuthModal() {
    if (isLoggedIn) {
        logout();
    } else {
        authModal.style.display = 'block';
    }
}

function closeAuthModal() {
    authModal.style.display = 'none';
}

function toggleAuthMode(e) {
    e.preventDefault();
    isSignUp = !isSignUp;
    
    if (isSignUp) {
        authTitle.textContent = 'Create Account';
        authSubmit.textContent = 'Sign Up';
        authSwitchText.textContent = 'Already have an account?';
        authSwitchLink.textContent = 'Sign in';
    } else {
        authTitle.textContent = 'Welcome Back';
        authSubmit.textContent = 'Sign In';
        authSwitchText.textContent = "Don't have an account?";
        authSwitchLink.textContent = 'Sign up';
    }
}

function handleAuth(e) {
    e.preventDefault();
    
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;
    
    // Simulate authentication
    if (email && password) {
        currentUser = {
            name: email.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
            email: email
        };
        isLoggedIn = true;
        closeAuthModal();
        updateUI();
        
        // Show success message
        showNotification(isSignUp ? 'Account created successfully!' : 'Welcome back!', 'success');
    } else {
        showNotification('Please fill in all fields', 'error');
    }
}

function logout() {
    currentUser = null;
    isLoggedIn = false;
    updateUI();
    showNotification('Logged out successfully', 'info');
}

function updateUI() {
    if (isLoggedIn) {
        authBtn.textContent = 'Logout';
        updateProfileInfo();
    } else {
        authBtn.textContent = 'Login';
    }
}

function updateProfileInfo() {
    if (currentUser) {
        const userName = document.getElementById('userName');
        const userEmail = document.getElementById('userEmail');
        
        if (userName) userName.textContent = currentUser.name;
        if (userEmail) userEmail.textContent = currentUser.email;
    }
}

// Route planner functionality
function initializePlanner() {
    const modeButtons = document.querySelectorAll('.mode-btn');
    
    modeButtons.forEach(button => {
        button.addEventListener('click', function() {
            modeButtons.forEach(btn => btn.classList.remove('active'));
            this.classList.add('active');
        });
    });
}

function planRoute() {
    const fromLocation = document.getElementById('fromLocation').value;
    const toLocation = document.getElementById('toLocation').value;
    
    if (!fromLocation || !toLocation) {
        showNotification('Please enter both starting location and destination', 'error');
        return;
    }
    
    // Simulate route planning
    const routeResults = document.getElementById('routeResults');
    routeResults.style.display = 'block';
    
    // Scroll to results
    routeResults.scrollIntoView({ behavior: 'smooth' });
    
    showNotification('Route planned successfully!', 'success');
}

// Quick action functions
function showNearbyStops() {
    showNotification('Finding nearby stops...', 'info');
    // Simulate finding stops
    setTimeout(() => {
        showNotification('Found 8 stops within 500m', 'success');
    }, 1500);
}

function showLiveUpdates() {
    showNotification('Loading live updates...', 'info');
    // Simulate loading updates
    setTimeout(() => {
        showNotification('All systems operational', 'success');
    }, 1000);
}

function showSafetyAlerts() {
    showPage('safety');
    showNotification('Showing current safety information', 'info');
}

// Notification system
function showNotification(message, type = 'info') {
    // Remove existing notification
    const existingNotification = document.querySelector('.notification');
    if (existingNotification) {
        existingNotification.remove();
    }
    
    // Create notification element
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.innerHTML = `
        <span>${message}</span>
        <button onclick="this.parentElement.remove()">&times;</button>
    `;
    
    // Add styles
    notification.style.cssText = `
        position: fixed;
        top: 100px;
        right: 20px;
        background: ${getNotificationColor(type)};
        color: white;
        padding: 1rem 1.5rem;
        border-radius: 0.5rem;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
        z-index: 3000;
        display: flex;
        align-items: center;
        gap: 1rem;
        min-width: 300px;
        animation: slideIn 0.3s ease;
    `;
    
    // Add animation styles
    const style = document.createElement('style');
    style.textContent = `
        @keyframes slideIn {
            from { transform: translateX(100%); opacity: 0; }
            to { transform: translateX(0); opacity: 1; }
        }
    `;
    document.head.appendChild(style);
    
    // Add close button styles
    const closeBtn = notification.querySelector('button');
    closeBtn.style.cssText = `
        background: none;
        border: none;
        color: white;
        font-size: 1.2rem;
        cursor: pointer;
        padding: 0;
        margin-left: auto;
    `;
    
    document.body.appendChild(notification);
    
    // Auto remove after 5 seconds
    setTimeout(() => {
        if (notification.parentElement) {
            notification.remove();
        }
    }, 5000);
}

function getNotificationColor(type) {
    const colors = {
        success: '#10b981',
        error: '#ef4444',
        warning: '#f59e0b',
        info: '#3b82f6'
    };
    return colors[type] || colors.info;
}

// Utility functions
function updateStats() {
    // Simulate real-time stats updates
    const statNumbers = document.querySelectorAll('.stat-number');
    statNumbers.forEach(stat => {
        const currentValue = parseInt(stat.textContent);
        const change = Math.floor(Math.random() * 10) - 5;
        if (currentValue + change > 0) {
            stat.textContent = (currentValue + change).toString();
        }
    });
}

function updateWeather() {
    // Simulate weather updates
    const temperatures = ['18°C', '19°C', '20°C', '21°C', '22°C', '23°C', '24°C'];
    const conditions = ['Sunny', 'Partly Cloudy', 'Cloudy', 'Light Rain'];
    
    const tempElement = document.querySelector('.temperature');
    const conditionElement = document.querySelector('.condition');
    
    if (tempElement && conditionElement) {
        tempElement.textContent = temperatures[Math.floor(Math.random() * temperatures.length)];
        conditionElement.textContent = conditions[Math.floor(Math.random() * conditions.length)];
    }
}

// Handle browser back/forward
window.addEventListener('hashchange', function() {
    const hash = window.location.hash.slice(1);
    if (hash && document.getElementById(hash + 'Page')) {
        showPage(hash);
    }
});

// Initialize page based on URL hash
window.addEventListener('load', function() {
    const hash = window.location.hash.slice(1);
    if (hash && document.getElementById(hash + 'Page')) {
        showPage(hash);
    }
});

// Simulate real-time updates
setInterval(updateStats, 30000); // Update stats every 30 seconds
setInterval(updateWeather, 60000); // Update weather every minute

// Add some interactivity to transport cards
document.addEventListener('click', function(e) {
    if (e.target.closest('.route-item')) {
        const routeItem = e.target.closest('.route-item');
        const routeNumber = routeItem.querySelector('.route-number').textContent;
        showNotification(`Showing details for Route ${routeNumber}`, 'info');
    }
});

// Add smooth scrolling for better UX
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
        e.preventDefault();
        const target = document.querySelector(this.getAttribute('href'));
        if (target) {
            target.scrollIntoView({
                behavior: 'smooth'
            });
        }
    });
});

// Add loading states for better UX
function showLoading(element) {
    element.style.opacity = '0.6';
    element.style.pointerEvents = 'none';
}

function hideLoading(element) {
    element.style.opacity = '1';
    element.style.pointerEvents = 'auto';
}

// Enhanced form validation
function validateEmail(email) {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email);
}

function validateForm(formElement) {
    const inputs = formElement.querySelectorAll('input[required]');
    let isValid = true;
    
    inputs.forEach(input => {
        if (!input.value.trim()) {
            input.style.borderColor = '#ef4444';
            isValid = false;
        } else if (input.type === 'email' && !validateEmail(input.value)) {
            input.style.borderColor = '#ef4444';
            isValid = false;
        } else {
            input.style.borderColor = '#d1d5db';
        }
    });
    
    return isValid;
}

// Add form validation to auth form
authForm.addEventListener('input', function(e) {
    if (e.target.tagName === 'INPUT') {
        e.target.style.borderColor = '#d1d5db';
    }
});

// Add keyboard shortcuts
document.addEventListener('keydown', function(e) {
    // Escape key closes modal
    if (e.key === 'Escape' && authModal.style.display === 'block') {
        closeAuthModal();
    }
    
    // Ctrl/Cmd + K opens route planner
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        showPage('planner');
        document.getElementById('fromLocation').focus();
    }
});

console.log('TransportHub app initialized successfully!');